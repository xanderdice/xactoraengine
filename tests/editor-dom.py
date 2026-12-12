# Test-only route bridge: real files, real project HTTP service and GLB importer,
# simulated renderer allocations. No WebGPU validation is implied.
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,json,tempfile,subprocess,urllib.request,urllib.error,re,base64,struct,zlib
root=Path(__file__).resolve().parents[1]
mock='''import {Clock} from './core/clock.js';
import {Renderer} from './renderer/renderer.js';
import {ScriptSystem} from './core/scripts.js';
import {World} from './core/world.js';
import {Physics} from './physics/physics.js';
import {Input,cameraRelativeMove} from './core/input.js';
import {updateCameraController,cameraViewTarget,cameraConsumesMovement} from './core/camera.js';
import {lookAt,perspective,multiply} from './core/math.js';
import {isSolidBoxGeometry} from './renderer/geometry.js';
export {boxGeometry,sphereGeometry} from './renderer/geometry.js';
export {Gizmos} from './renderer/gizmos.js';
export {serializeScene,instantiateScene,sceneNodeDocument,sceneComponentSchemas,sceneComponentOptions,sceneLimits,validateSceneComponent,validateSceneComponents,captureSceneComponent,sceneModelRoot,sceneActantCount,sceneModelAnimation,setSceneModelClip,controlSceneModelAnimation,seekSceneModelAnimation} from './core/scene.js';
export class xactoraengine {
 static async create(canvas,options){const e=new xactoraengine(canvas,options);globalThis.__testEngine=e;return e;}
 constructor(canvas,options={}){this.clock=new Clock();this.world=new World();this.root=this.world.root;this.physics=new Physics(this.world);this.scripts=new ScriptSystem(this);this.frameSystems=new Set();this.unscaledSystems=new Set();this.input=new Input(canvas);this.device={createShaderModule:()=>({}),createRenderPipelineAsync:async()=>({})};
 this.renderer={canvas,device:this.device,format:'rgba8unorm',meshes:new Set(),materials:new Set(),stats:{},cameraF:new Float32Array(20),createMesh(g){const m={firstVertex:g.vertices[0],radius:g.radius,solidBox:isSolidBoxGeometry(g),vertex:{size:g.vertices.byteLength},index:{size:g.indices.byteLength},vertexCount:g.vertices.length/8,indexCount:g.indices.length};this.meshes.add(m);return m;},createMaterial(){const m={buffer:{size:80},data:[1,1,1,1,0,.65],alphaMode:"opaque"};this.materials.add(m);return m;}};}
 createActant(n){return this.world.createActant(n);}
 startPreview(){if(this.running)return;this.running=true;const tick=()=>{if(!this.running)return;for(const f of this.unscaledSystems)f(1/60);for(const f of this.frameSystems)f(1/60,0,1/60);if(this.camera){const r=this.renderer,m=this.camera.transform.update(),c=this.camera.getComponent('camera'),p=Array.from(m.slice(12,15));r.cameraF.set(p,16);r.view=lookAt(p,cameraViewTarget(this.camera,m));r.proj=perspective((c.fov??60)*Math.PI/180,Math.max(1,r.canvas.clientWidth)/Math.max(1,r.canvas.clientHeight),c.near??.1,c.far??1000);r.vp=multiply(r.proj,r.view);r.gizmos?.build();}this.raf=requestAnimationFrame(tick);};this.raf=requestAnimationFrame(tick);}
 memoryReport(){return {heap:null,textureSourceBytes:this.renderer.textureManager.report().sourceBytes,gpuTrackedBytes:this.renderer.resources.bytes};}
 stop(){this.running=false;cancelAnimationFrame(this.raf);this.input.clear();}
 dispose(){this.stop();this.scripts.dispose();this.input.dispose();this.disposed=true;return Promise.resolve();}
}'''
mock="import {loadGLB} from './assets/glb.js';\nimport {CPUFrameProfiler} from './gpu/profiler.js';\n"+mock
mock=mock.replace('createActant(n){return this.world.createActant(n);}', 'createActant(n){return this.world.createActant(n);}\n loadGLB(input,options){return loadGLB(this,input,options);}')
mock=mock.replace('createMaterial(){const m={buffer:{size:80},data:[1,1,1,1,0,.65],alphaMode:"opaque"};', 'createMaterial(o={}){const m={buffer:{size:80},data:[...(o.color??[1,1,1,1]),o.metallic??0,o.roughness??.65],alphaMode:"opaque"};')
# Native browser decoder and actual TextureManager; only GPU device calls are simulated.
mock="import {TextureManager} from './gpu/textures.js';\nimport {Resources} from './gpu/resources.js';\nimport {ResourcePolicy} from './gpu/resource-policy.js';\n"+mock
mock=mock.replace('alphaMode:"opaque"};this.materials.add(m);', 'alphaMode:o.alphaMode??"opaque",textures:[o.texture,o.normalMap,o.ormMap,o.aoMap,o.emissiveMap]};this.materials.add(m);')
mock=mock.replace('this.materials.add(m);return m;}};}', '''this.materials.add(m);return m;}};
 globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2};
 Object.assign(this.device,{features:new Set(),limits:{maxTextureDimension2D:4096},createTexture(d){return {width:d.size[0],height:d.size[1],createView(){return this;},destroy(){}};},queue:{writeTexture(){},async onSubmittedWorkDone(){}}});
 const r=this.renderer;r.setCanvasResolution=Renderer.prototype.setCanvasResolution;r.setRenderFilter=Renderer.prototype.setRenderFilter;r.profiler={supported:false,interval:0};r.cpuProfiler=new CPUFrameProfiler();r.resources=new Resources(this.device);r.resourcePolicy=new ResourcePolicy(r.resources);r.textureManager=new TextureManager(this.device,r.resources);
 }''')
# Simulated GPU readback for 3D preview orchestration only; not a visual test.
mock=mock.replace('globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2};','globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2,RENDER_ATTACHMENT:4,COPY_SRC:8};globalThis.GPUBufferUsage={COPY_DST:1,MAP_READ:2};globalThis.GPUMapMode={READ:1};')
mock=mock.replace('r.textureManager=new TextureManager(this.device,r.resources);','''r.textureManager=new TextureManager(this.device,r.resources);
 r.postprocessing={enabled:true};r.environment={background:true,weather:{enabled:false}};r.fog={enabled:false};r.clearColor=[0,0,0,1];r.tonemap='neutral';r.exposure=1;r.lod={debug:false};
 Object.assign(this.device,{pushErrorScope(){},async popErrorScope(){return null;},createBuffer({size}){return {async mapAsync(){},getMappedRange(){const bytes=new Uint8Array(size),id=this.captureId??0;bytes[0]=id&255;bytes[1]=(id>>>8)&255;bytes[2]=(id>>>16)&255;return bytes.buffer;},unmap(){},destroy(){}};},createCommandEncoder:()=>({copyTextureToBuffer:(_,{buffer})=>{buffer.captureId=this.__previewCaptures.length;},finish(){return {};}})});this.device.queue.submit=()=>{};
 r.render=(camera,timing,target)=>{if(target){this.__previewCapture={size:target.width,subjects:[...this.world.query('render')].map(c=>c.actant.name)};(this.__previewCaptures??=[]).push(this.__previewCapture);}};
 ''')
# Actual native clip sampling with simulated skin buffers (not a GPU visual test).
mock="import {AnimationSystem} from './animation/animator.js';\nimport {samplePose} from './animation/pose.js';\n"+mock
mock=mock.replace('r.postprocessing={enabled:true};','''this.animation=new AnimationSystem(this.world);r.animation=this.animation;
 const skinAssets=new Set(),skinMeshes=new Set();r.skinning={assets:skinAssets,meshes:skinMeshes,slots:new Set(),createAsset(g,j,w,s,m){const a={radius:g.radius,skeleton:s,bind:samplePose(s),morph:m};skinAssets.add(a);return a;},createMesh(a,actor,morphState){const m={radius:a.radius,skinAsset:a,skinActor:actor,morphState};skinMeshes.add(m);r.meshes.add(m);return m;},releaseMesh(m){skinMeshes.delete(m);r.meshes.delete(m);},releaseAsset(a){skinAssets.delete(a);}};
 r.postprocessing={enabled:true};''')
mock=mock.replace("subjects:[...this.world.query('render')].map(c=>c.actant.name)","subjects:[...this.world.query('render')].map(c=>c.actant.name),clips:[...this.world.query('animator')].map(c=>({name:c.clip?.name,time:this.animation.getSampleTime(c.actant)}))")
# Real Web Audio context and decoder; only the renderer remains simulated.
mock="import {AudioSystem} from './audio/audio.js';\n"+mock
mock=mock.replace('this.animation=new AnimationSystem(this.world);','this.audio=new AudioSystem(this.world,this.renderer.resourcePolicy);this.animation=new AnimationSystem(this.world);')
mock=mock.replace('for(const f of this.frameSystems)f(1/60,0,1/60);','this.audio?.update();for(const f of this.frameSystems)f(1/60,0,1/60);')
# Use the real pipeline counters and validation on the simulated engine, not a
# second implementation of the admission policy.
mock+='''
import {xactoraengine as RealEngine} from '@project/src/engine-real.js';
for(const name of ['setFrameQueueLimit','framePipelineReport','canSubmitFrame','trackFrameSubmission'])xactoraengine.prototype[name]=RealEngine.prototype[name];
'''
def png():
    def chunk(kind,data):return struct.pack('>I',len(data))+kind+data+struct.pack('>I',zlib.crc32(kind+data)&0xffffffff)
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',2,2,8,6,0,0,0))+chunk(b'IDAT',zlib.compress((b'\x00'+bytes([255,0,0,255,0,255,0,255]))*2))+chunk(b'IEND',b'')
with tempfile.TemporaryDirectory() as tmp:
    base=Path(tmp)/'projects webgpu'
    code="""import {createServer} from 'node:http';import {EditorProjects,editorRequest} from './tools/editor-projects.js';const projects=new EditorProjects(process.argv[1]);createServer((req,res)=>editorRequest(req,res,projects)).listen(0,'127.0.0.1',function(){const port=this.address().port;projects.previewOrigins=[`http://127.0.0.1:${port}`];console.log(port)});"""
    server=subprocess.Popen(['node','--input-type=module','-e',code,str(base)],cwd=root,stdout=subprocess.PIPE,text=True)
    try:
        port=int(server.stdout.readline())
        def rpc(source,body,headers,binary):
            data=base64.b64decode(body) if binary else body.encode()
            request=urllib.request.Request(f'http://127.0.0.1:{port}',data=data,headers=headers)
            try:
                with urllib.request.urlopen(request,timeout=30) as r:
                    raw=r.read();kind=r.headers.get('Content-Type');is_binary=kind=='application/octet-stream'
                    return {'status':r.status,'body':base64.b64encode(raw).decode() if is_binary else raw.decode(),'binary':is_binary,'headers':dict(r.headers.items())}
            except urllib.error.HTTPError as e:return {'status':e.code,'body':e.read().decode(),'binary':False,'headers':dict(e.headers.items())}
        # Map each real module exactly once, avoiding recursively embedded data URLs.
        modules={}
        def module(file,real=False):
            file=file.resolve();key='@project/src/engine-real.js' if real else '@project/'+file.relative_to(root).as_posix()
            if key in modules:return key
            modules[key]='';code=mock if not real and file==root/'src/engine.js' else file.read_text()
            pattern=r"(\bfrom\s*|\bimport\s*\(?\s*)(['\"])(\.{1,2}/[^'\"]+)\2"
            code=re.sub(pattern,lambda m:m.group(1)+json.dumps(module(file.parent/m.group(3))),code)
            modules[key]='data:text/javascript;base64,'+base64.b64encode(code.encode()).decode();return key
        module(root/'src/engine.js',real=True)
        entry=module(root/'editor/main.js')
        logo_url='data:image/webp;base64,'+base64.b64encode((root/'editor/xactoraengine.webp').read_bytes()).decode()
        html=(root/'editor/index.html').read_text().replace('<link rel="stylesheet" href="style.css">','<style>'+(root/'editor/style.css').read_text().replace('url("xactoraengine.webp")','url("'+logo_url+'")')+'</style>').replace('<link rel="stylesheet" href="switch.css">','<style>'+(root/'editor/switch.css').read_text()+'</style>').replace('<link rel="stylesheet" href="../src/core/game-ui.css">','<style>'+(root/'src/core/game-ui.css').read_text()+'</style>').replace('<script type="module" src="main.js"></script>','<script type="importmap">'+json.dumps({'imports':modules})+'</script>')
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
            errors=[]
            def boot(saved=None):
                page=browser.new_page(viewport={'width':1440,'height':900});page.set_default_timeout(12000);page.on('pageerror',lambda e:errors.append(str(e)));page.expose_binding('__rpc',rpc)
                page.set_content(html)
                # Browser navigation to network origins is restricted in the test environment.
                # Use the real DOM/dialogs and a test-only storage implementation on about:blank.
                page.evaluate("""saved=>{const values={...saved};Object.defineProperty(window,'localStorage',{value:{getItem:k=>Object.hasOwn(values,k)?values[k]:null,setItem:(k,v)=>{values[k]=String(v)},removeItem:k=>{delete values[k]}}});window.__storageSnapshot=()=>({...values});window.fetch=async(url,options)=>{if(url!=='/__editor/project')throw Error('Unexpected fetch');const binary=options.body instanceof Blob;let body=options.body;if(binary){const bytes=new Uint8Array(await body.arrayBuffer());let raw='';for(let i=0;i<bytes.length;i+=32768)raw+=String.fromCharCode(...bytes.subarray(i,i+32768));body=btoa(raw);}const result=await __rpc(body,options.headers,binary);return new Response(result.binary?Uint8Array.from(atob(result.body),c=>c.charCodeAt(0)):result.body,{status:result.status,headers:result.headers});};}""",saved or {})
                # Data URLs cannot resolve relative Worker entry URLs; this DOM
                # harness exercises the native main-thread fallback only.
                page.evaluate("Object.defineProperty(window,'Worker',{configurable:true,value:undefined})")
                page.evaluate('(entry)=>{import(entry).catch(e=>{document.getElementById("status").textContent=e.message;console.error(e)})}',entry);return page
            def restart(page,saved=None):
                if saved is None:saved=page.evaluate('__storageSnapshot()')
                # Stop speculative rendering before destroying the test-only RPC bridge.
                if not page.locator('#projectDialog').is_visible():
                    page.locator('.workspaces [data-layer=settings]').click();page.locator('#settings').wait_for(state='visible')
                page.close();return boot(saved)
            layouts=[]
            def check_inspector(kind):
                data=page.evaluate("""kind=>{const root=document.querySelector('#viewport'),form=document.querySelector('#inspector'),body=form.parentElement,old=root.style.getPropertyValue('--right'),results=[];try{for(const w of [180,220,320,460]){root.style.setProperty('--right',w+'px');const rows=[...form.querySelectorAll('.component-body label:not(.vector label),.optional')].filter(r=>r.getClientRects().length),dt=[...form.querySelectorAll('dt')];const aligned=rows.every(r=>{const a=r.children[0].getBoundingClientRect(),b=r.children[1].getBoundingClientRect();return Math.abs(a.top-b.top)<1;})&&dt.every(r=>Math.abs(r.getBoundingClientRect().top-r.nextElementSibling.getBoundingClientRect().top)<1);const bounds=form.getBoundingClientRect();const contained=[...form.querySelectorAll('button,select,input,fieldset,canvas,h3,dt,dd')].filter(e=>e.getClientRects().length).every(e=>{const r=e.getBoundingClientRect();return r.left>=bounds.left-1&&r.right<=bounds.right+1;});results.push({kind,width:w,panel:body.clientWidth,form:form.clientWidth,scroll:body.scrollWidth,aligned,contained,maxRow:Math.max(0,...rows.map(r=>r.getBoundingClientRect().height))});}}finally{if(old)root.style.setProperty('--right',old);else root.style.removeProperty('--right');}return results;}""",kind)
                assert all(r['aligned'] and r['contained'] and r['scroll']<=r['panel']+1 for r in data),data
                layouts.extend(data)
            page=boot();page.locator('#projectDialog').wait_for(state='visible')
            # Startup gate: keyboard, menu and picker cannot bypass the modal.
            assert page.locator('header').evaluate('el=>el.inert') and page.locator('main').evaluate('el=>el.inert')
            assert not page.locator('#projectCancel').is_visible();page.keyboard.press('Escape');assert page.locator('#projectDialog').is_visible()
            page.locator('#projectOpenMode').click();page.locator('#projectForm [name=path]').fill(str(base/'missing'));page.locator('#projectConfirm').click();page.locator('#projectDialog .dialog-error').wait_for();page.wait_for_function("document.querySelector('#projectDialog .dialog-error').textContent.length>0")
            assert page.locator('#projectDialog').is_visible() and page.locator('main').evaluate('el=>el.inert')
            page.locator('#projectCreateMode').click();page.locator('#projectForm [name=name]').fill('Test');page.locator('#projectConfirm').click();page.locator('#projectDialog').wait_for(state='hidden');project=base/'Test'
            assert not page.locator('main').evaluate('el=>el.inert');assert page.evaluate("localStorage.getItem('xeProjectName')")=='Test';assert page.evaluate("localStorage.getItem('xeProjectPath')")==str(project)
            print('Startup gate: modal mandatory, Escape blocked, invalid open rejected, creation and browser persistence passed',flush=True)
            if os.environ.get('XE_INDEPENDENT_SELECTION_ONLY')=='1':
                scene_path=project/'scenes/Main.json'
                tree=page.locator('#tree');assets=page.locator('#assets');form=page.locator('#inspector')
                cube=tree.locator('.tree-label').filter(has_text='Cube').first;sphere=tree.locator('.tree-label').filter(has_text='Sphere').first;floor=tree.locator('.tree-label').filter(has_text='Floor').first
                def row_id(label):return label.locator('..').get_attribute('data-guid')
                cube_id,sphere_id,floor_id=map(row_id,[cube,sphere,floor])
                def selected_scene():return set(tree.locator('.tree-row.selected').evaluate_all('rows=>rows.map(r=>r.dataset.guid)'))
                def selected_assets():return set(assets.locator('.asset-item[aria-pressed=true]').evaluate_all('rows=>rows.map(r=>r.dataset.assetPath)'))
                def gizmos(ids):
                    page.wait_for_function("ids=>{const g=__testEngine.renderer.gizmos;return g.selected&&g.handles.length>0&&JSON.stringify((g.selectionGroup??[g.selected]).map(a=>a.guid).sort())===JSON.stringify(ids.sort())}",arg=list(ids))
                for name in ['First','Second']:
                    page.locator('#newAsset').click();page.locator('#assetForm [name=kind]').select_option('material');page.locator('#assetForm [name=name]').fill(name);page.locator('#assetForm [type=submit]').click();page.locator('#assetDialog').wait_for(state='hidden')
                first=assets.locator('[data-asset-path="First.mat"]');second=assets.locator('[data-asset-path="Second.mat"]')
                cube.click();sphere.click(modifiers=['Control']);ids={cube_id,sphere_id};assert selected_scene()==ids;gizmos(ids)
                authored=scene_path.read_bytes()
                first.click();form.locator('fieldset').first.wait_for();assert selected_scene()==ids;gizmos(ids);assert selected_assets()=={'First.mat'}
                second.click(modifiers=['Control']);assert selected_assets()=={'First.mat','Second.mat'};assert selected_scene()==ids;gizmos(ids)
                assert '2' in form.inner_text();page.keyboard.press('Delete');page.keyboard.press('Control+d');assert selected_scene()==ids and scene_path.read_bytes()==authored
                floor.click(modifiers=['Control']);ids.add(floor_id);assert selected_scene()==ids;gizmos(ids);assert selected_assets()=={'First.mat','Second.mat'}
                cube.click();assert selected_scene()=={cube_id} and selected_assets()=={'First.mat','Second.mat'}
                first.click();assert selected_scene()=={cube_id};gizmos({cube_id});assert selected_assets()=={'First.mat'}
                assets.evaluate('el=>el.click()');page.wait_for_function("!document.querySelector('#assets .asset-item[aria-pressed=true]')");assert selected_assets()==set() and selected_scene()=={cube_id};assert form.locator('[data-actant-name]').is_visible()
                page.keyboard.press('Delete');assert scene_path.read_bytes()==authored
                cube.click();form.locator('[data-material-id]').click();form.locator('h3').filter(has_text='matte').wait_for();assert selected_scene()=={cube_id};gizmos({cube_id})
                cube.click();form.locator('[data-material-id] + button[data-icon=open-project]').click();page.locator('#materialDialog').wait_for(state='visible');page.locator('#cancelMaterial').click();page.locator('#materialDialog').wait_for(state='hidden')
                first.click();assert selected_scene()=={cube_id};tree.evaluate('el=>el.click()');page.wait_for_function("id=>document.querySelector('#tree .tree-row.selected')?.dataset.guid!==id",arg=cube_id);assert cube_id not in selected_scene() and selected_assets()=={'First.mat'}
                cube.click();first.click();gizmos({cube_id})
                canvas=page.locator('#sceneCanvas')
                # Real canvas event path with a deterministic pick in the simulated GPU harness.
                page.evaluate("id=>{const e=__testEngine,g=e.renderer.gizmos;window.__originalPick=g.pick;window.__originalHit=g.hit;g.pick=()=>e.world.guids.get(id);g.hit=()=>false;}",sphere_id)
                canvas.click(position={'x':30,'y':30});page.wait_for_function("id=>document.querySelector('#tree .tree-row.selected')?.dataset.guid===id",arg=sphere_id)
                page.evaluate("()=>{const g=__testEngine.renderer.gizmos;g.pick=window.__originalPick;g.hit=window.__originalHit;}")
                assert selected_assets()=={'First.mat'};gizmos({sphere_id});assert form.locator('[data-actant-name]').is_visible()
                assert scene_path.read_bytes()==authored and not errors,errors
                print('Independent selections DOM: scene and asset multi-selection, gizmos, keyboard protection, empty panel clearing, resident navigation, picker and viewport selection; scene unchanged',flush=True)
                browser.close();raise SystemExit(0)
            if os.environ.get('XE_COMPONENT_LAYOUT_ONLY')=='1':
                scene_path=project/'scenes/Main.json'
                page.locator('#tree .tree-label').filter(has_text='Cube').first.click()
                guid=page.locator('#tree .tree-row.selected').get_attribute('data-guid')
                add=page.locator('#inspector section[data-section="Añadir componente"]')
                assert add.is_visible() and add.evaluate('el=>el.previousElementSibling.dataset.section==="Actante"&&el.tagName==="SECTION"')
                assert add.locator('select').evaluate('el=>[...el.options].every(o=>o.textContent===o.value&&/^[a-z][a-zA-Z0-9]*$/.test(o.value))')
                def section(kind):return page.locator(f'#inspector details[data-section="{kind}"]')
                def persisted(kind):return json.loads(scene_path.read_text())['entities'][guid]['components'][kind]['enabled']
                def actual(kind):return page.evaluate('([id,kind])=>{const w=__testEngine.world,a=w.guids.get(id),c=a.getComponent(kind);return [a.enabled,c.enabled,[...w.query(kind)].includes(c)]}',[guid,kind])
                render=section('render')
                for width in [180,220,320,460]:
                    alignment=page.evaluate("width=>{const root=document.querySelector('#viewport');root.style.setProperty('--right',width+'px');const top=e=>e.getBoundingClientRect().top;const mesh=document.querySelector('#inspector [data-mesh-id]'),material=document.querySelector('#inspector [data-material-id]'),color=document.querySelector('#inspector .color-vector');return [Math.abs(top(mesh)-top(mesh.nextElementSibling)),Math.abs(top(material)-top(material.nextElementSibling)),Math.abs(top(color.firstElementChild)-top(color.querySelector('.vector')))];}",width)
                    assert max(alignment)<1,alignment
                    assert render.locator('summary > button').evaluate_all("buttons=>buttons.map(b=>b.dataset.icon)")==['copy','paste','trash']
                    assert render.locator('summary [data-icon=paste]').is_disabled()
                page.evaluate("()=>document.querySelector('#viewport').style.removeProperty('--right')")
                check_inspector('render inline color')
                color=render.locator('.color-vector .vector input').first
                color.fill('0.4');color.press('Tab');page.locator('#savingIndicator').wait_for(state='hidden')
                render.locator('summary [data-icon=copy]').click()
                color.fill('0.7');color.press('Tab');page.locator('#savingIndicator').wait_for(state='hidden')
                render.locator('summary').click(position={'x':12,'y':12})
                render.locator('summary [data-icon=paste]').click();page.locator('#savingIndicator').wait_for(state='hidden')
                assert json.loads(scene_path.read_text())['entities'][guid]['components']['render']['color'][0]==.4
                assert not render.evaluate('el=>el.open')
                for kind in ['render','camera','cameraController','light','collider','rigidbody','character','npc','script','audioListener','audioSource']:
                    if kind!='render':
                        add.locator('select').select_option(kind);add.locator('button:not([data-paste-component])').click();page.locator('#savingIndicator').wait_for(state='hidden')
                    panel=section(kind);toggle=panel.locator('summary input.component-enabled')
                    assert panel.locator('summary').inner_text().strip()==kind and toggle.is_checked()
                    assert panel.locator('summary > button').evaluate_all("buttons=>buttons.map(b=>b.dataset.icon)")==['copy','paste','trash']
                    assert panel.locator('summary [data-icon=paste]').is_disabled()==(kind!='render')
                    if panel.evaluate('el=>el.open'):panel.locator('summary').click(position={'x':12,'y':12})
                    toggle.uncheck();page.locator('#savingIndicator').wait_for(state='hidden')
                    assert persisted(kind) is False and actual(kind)==[True,False,False] and not panel.evaluate('el=>el.open')
                    toggle.check();page.locator('#savingIndicator').wait_for(state='hidden')
                    assert persisted(kind) is True and actual(kind)==[True,True,True] and not panel.evaluate('el=>el.open')
                    # Leave rigidbody disabled before adding an independently enabled character.
                    if kind=='rigidbody':toggle.uncheck();page.locator('#savingIndicator').wait_for(state='hidden')
                assert add.is_visible() and add.locator('select').is_disabled() and add.locator('button:not([data-paste-component])').is_disabled()
                # Undo and redo the last activation, without affecting any other component.
                page.locator('#menubar summary').nth(1).click();page.locator('#undo').click();page.locator('#savingIndicator').wait_for(state='hidden');assert persisted('audioSource') is False
                page.locator('#menubar summary').nth(1).click();page.locator('#redo').click();page.locator('#savingIndicator').wait_for(state='hidden');assert persisted('audioSource') is True
                assert not errors,errors
                print('Component layout DOM: canonical names, permanent add panel, top aligned references and inline color, all eleven authored component toggles, query and disk state, collapsed sections, Undo/Redo passed',flush=True)
                browser.close();raise SystemExit(0)
            if os.environ.get('XE_RENDER_REFERENCES_ONLY')=='1':
                scene_path=project/'scenes/Main.json';render=page.locator('#inspector details[data-section="render"]')
                cube=page.locator('#tree .tree-label').filter(has_text='Cube').first;camera=page.locator('#tree .tree-label').filter(has_text='Camera').first;sphere=page.locator('#tree .tree-label').filter(has_text='Sphere').first
                def show(selector):
                    ref=render.locator(selector);ref.scroll_into_view_if_needed();ref.locator('canvas').wait_for();assert ref.locator('canvas').evaluate('el=>el.width===64&&el.height===64');return ref
                cube.click();guid=page.locator('#tree .tree-row.selected').get_attribute('data-guid');before=scene_path.read_bytes()
                assert render.locator('summary button[data-icon=trash]').get_attribute('aria-label')=='Quitar componente'
                assert render.locator('.component-body button[data-icon=trash]').count()==0
                assert render.locator('button[data-icon=open-project]').count()==2 and render.locator('[data-material-id] + button[data-icon=open-project]').count()==1
                assert show('[data-mesh-id]').inner_text()=='box';assert show('[data-material-id]').inner_text()=='matte'
                captures=page.evaluate('()=>__testEngine.__previewCaptures.length');camera.click();cube.click();show('[data-mesh-id]');show('[data-material-id]');assert page.evaluate('()=>__testEngine.__previewCaptures.length')==captures
                # Closed section does not schedule captures; re-opening starts the missing sphere.
                render.locator('summary').click(position={'x':20,'y':12});assert not render.evaluate('el=>el.open')
                sphere.click();page.wait_for_timeout(250);assert not render.evaluate('el=>el.open');assert page.evaluate('()=>__testEngine.__previewCaptures.length')==captures
                render.locator('summary').click(position={'x':20,'y':12});show('[data-mesh-id]');assert page.evaluate('()=>__testEngine.__previewCaptures.length')==captures+1
                cube.click();check_inspector('Compact Render');render.locator('summary').click(position={'x':20,'y':12});render.locator('summary button[data-icon=trash]').click();page.locator('#savingIndicator').wait_for(state='hidden');assert 'render' not in json.loads(scene_path.read_text())['entities'][guid]['components']
                page.locator('#menubar summary').nth(1).click();page.locator('#undo').click();page.wait_for_function('()=>document.querySelector("#inspector details[data-section=render]")!==null');page.locator('#savingIndicator').wait_for(state='hidden');assert scene_path.read_bytes()==before
                if not render.evaluate('el=>el.open'):render.locator('summary').click(position={'x':20,'y':12})
                # Import two actual material slots on a multi-primitive GLB.
                binary=(root/'editor/audits/assets/lod-sample.glb').read_bytes();length=struct.unpack_from('<I',binary,12)[0];doc=json.loads(binary[20:20+length]);tail=binary[20+length:]
                doc['meshes'][0]['name']='TwinMesh';doc['materials'][0]['name']='Copper';doc['materials'].append({'name':'Blue','pbrMetallicRoughness':{'baseColorFactor':[0,0,1,1]}});doc['meshes'][0]['primitives'].append({**doc['meshes'][0]['primitives'][0],'material':1})
                raw=json.dumps(doc,separators=(',',':')).encode();raw+=b' '*(-len(raw)%4);fixture=struct.pack('<III',0x46546c67,2,20+len(raw)+len(tail))+struct.pack('<II',len(raw),0x4e4f534a)+raw+tail
                with page.expect_file_chooser() as chooser:page.locator('#importAssets').click()
                chooser.value.set_files({'name':'twin.glb','mimeType':'model/gltf-binary','buffer':fixture});page.wait_for_function("document.querySelector('#status').textContent==='Assets importados: 1/1'")
                page.locator('#assets .asset-item').filter(has_text='twin').dblclick();glb=page.locator('#assets .asset-item').filter(has_text='twin.glb');glb.click();page.locator('#inspector button').filter(has_text='Añadir a escena').click();page.wait_for_function("document.querySelector('#status').textContent==='Asset aplicado'")
                # Root overview shows both distinct actual material references; read-only as the primitive owns assignment.
                refs=render.locator('[data-render-preview=material]');assert refs.count()==2
                for i in range(2):refs.nth(i).scroll_into_view_if_needed();refs.nth(i).locator('canvas').wait_for()
                names=refs.locator('.render-reference-name').all_text_contents();assert any('Copper' in n for n in names) and any('Blue' in n for n in names),names
                for i in range(2):
                    id=refs.nth(i).get_attribute('data-reference-id');cached=page.locator(f'#assets [data-asset-id="{id}"] canvas.asset-preview-thumb');cached.wait_for();assert cached.evaluate('el=>el.isConnected');assert refs.nth(i).locator('canvas').evaluate('el=>el.isConnected')
                show('[data-render-preview=model]');check_inspector('Multiple materials')
                scene=json.loads(scene_path.read_text());mesh_id=next(id for id,path in json.loads((project/'Test.xac').read_text())['assets'].items() if path=='twin/twin.glb')+':mesh:1'
                node_id=next(id for id,node in scene['entities'].items() if node['components'].get('render',{}).get('mesh')==mesh_id)
                page.locator('#filter').fill(node_id);page.locator(f'#tree .tree-row[data-guid="{node_id}"] .tree-label').click();page.locator('#filter').fill('')
                primitive=show('[data-mesh-id]');assert primitive.get_attribute('data-mesh-id')==mesh_id and primitive.inner_text()=='TwinMesh · 2',primitive.inner_text()
                assert show('[data-material-id]').get_attribute('data-reference-id') in [id for id,path in json.loads((project/'Test.xac').read_text())['assets'].items() if 'Blue' in path]
                authored=scene_path.read_bytes();primitive.click();page.locator('#inspector h3').filter(has_text=mesh_id).wait_for();assert scene_path.read_bytes()==authored
                page.locator(f'#tree .tree-row[data-guid="{node_id}"] .tree-label').click();material=show('[data-material-id]');material_id=material.get_attribute('data-reference-id');material.click();page.locator('#inspector fieldset').first.wait_for();assert page.locator(f'#assets [data-asset-id="{material_id}"][aria-pressed=true]').count()==1;assert scene_path.read_bytes()==authored
                cube.click();show('[data-mesh-id]').click();page.locator('#inspector h3').filter(has_text='box').wait_for();cube.click();show('[data-material-id]').click();page.locator('#inspector h3').filter(has_text='matte').wait_for();cube.click();render.locator('[data-material-id] + button[data-icon=open-project]').click();page.locator('#materialDialog').wait_for(state='visible');page.locator('#cancelMaterial').click();page.locator('#materialDialog').wait_for(state='hidden')
                assert not errors,errors;print('Render references DOM: header trash, collapsed lazy capture, shared cache reuse, byte-exact Undo, two actual GLB materials and layout passed',flush=True);browser.close();raise SystemExit(0)
            if os.environ.get('XE_INLINE_PROPERTIES_ONLY')=='1':
                scene_path=project/'scenes/Main.json'
                page.locator('#tree .tree-label').filter(has_text='Camera').first.click()
                guid=page.locator('#tree .tree-row.selected').get_attribute('data-guid')
                def data(kind='camera'):return json.loads(scene_path.read_text())['entities'][guid]['components'][kind]
                def settled():page.locator('#savingIndicator').wait_for(state='hidden')
                def field(section,label,control='input'):
                    return page.locator(f'#inspector details[data-section="{section}"] label').filter(has=page.locator('span').get_by_text(label,exact=True)).locator(control)
                def clear(section,label):return page.locator(f'#inspector details[data-section="{section}"] button.property-clear[aria-label="Quitar valor fijado · {label}"]')
                def border(control):return control.evaluate('el=>getComputedStyle(el).borderStyle')
                def state(control):return control.get_attribute('data-property-state')
                def menu(which):
                    page.locator('#menubar summary').nth(1).click();page.locator('#'+which).click();settled()
                fov=field('camera','fov');original=scene_path.read_bytes()
                assert state(fov)=='pinned' and border(fov)=='solid' and clear('camera','fov').is_visible()
                clear('camera','fov').click();settled();assert 'fov' not in data() and state(fov)=='pinned' and border(fov)=='solid' and fov.input_value()=='60' and not clear('camera','fov').is_visible()
                absent=scene_path.read_bytes();fov.focus();assert scene_path.read_bytes()==absent
                fov.fill('75');assert state(fov)=='pinned' and clear('camera','fov').is_visible() and scene_path.read_bytes()==absent,(fov.input_value(),state(fov),data())
                clear('camera','fov').click();assert fov.input_value()=='60' and state(fov)=='pinned' and scene_path.read_bytes()==absent,(fov.input_value(),state(fov),data())
                fov.fill('75');fov.press('Tab');settled();assert data()['fov']==75 and state(fov)=='pinned'
                fov.fill('');fov.press('Tab');settled();assert 'fov' not in data() and state(fov)=='pinned' and fov.input_value()=='60'
                menu('undo');assert data()['fov']==75;menu('redo');assert 'fov' not in data()
                menu('undo');menu('undo');menu('undo');assert scene_path.read_bytes()==original
                # A real optional boolean remains distinct from a false authored value.
                follow=field('camera','followPlayer');assert state(follow)=='pinned' and not follow.is_checked() and not follow.evaluate('el=>el.indeterminate');follow.check();settled();assert data()['followPlayer'] is True
                follow.uncheck();settled();assert data()['followPlayer'] is False and state(follow)=='pinned'
                clear('camera','followPlayer').click();settled();assert 'followPlayer' not in data()
                # Preserve the complete vector when one axis is first authored; clear removes the entire property.
                vector=page.locator('#inspector details[data-section="camera"] .vector[aria-label="target"] input')
                if 'target' in data():clear('camera','target').click();settled()
                assert vector.count()==3 and all(state(vector.nth(i))=='pinned' for i in range(3))
                expected=[float(vector.nth(i).input_value()) for i in range(3)];expected[0]=2;vector.first.fill('2');vector.first.press('Tab');settled();assert data()['target']==expected
                clear('camera','target').click();settled();assert 'target' not in data()
                # A mode-inapplicable property is visible, disabled and inert, not dashed.
                add=page.locator('#inspector section[data-section="Añadir componente"]')
                add.locator('select').select_option('cameraController');add.locator('button:not([data-paste-component])').click();settled()
                mode=field('cameraController','mode','select');distance=field('cameraController','distance')
                assert distance.is_visible() and distance.is_disabled() and border(distance)=='solid' and distance.evaluate('el=>getComputedStyle(el).opacity')=='0.35' and distance.get_attribute('title')
                mode.select_option('thirdPerson');settled();assert not distance.is_disabled() and data('cameraController')['mode']=='thirdPerson'
                clear('cameraController','mode').click();settled();assert 'mode' not in data('cameraController') and state(mode)=='pinned' and mode.input_value()=='fixed' and distance.is_disabled()
                mode.select_option('thirdPerson');settled();assert data('cameraController')['mode']=='thirdPerson'
                check_inspector('inline-properties')
                for theme in ['ice','matrix','graphite']:
                    page.evaluate('theme=>document.documentElement.dataset.theme=theme',theme)
                    assert border(mode)=='solid' and border(fov)=='solid' and distance.evaluate('el=>getComputedStyle(el).opacity')=='1'
                assert not errors,errors
                print('Inline editing: native number, bool, vector, enum, disabled, draft reset, blur, disk absence, Undo/Redo, layout and themes passed',flush=True)
                browser.close();raise SystemExit(0)
            if os.environ.get('XE_PROJECT_DIALOG_ONLY')=='1':
                page.locator('#openProject').evaluate('el=>el.click()');page.locator('#projectDialog').wait_for(state='visible')
                page.locator('#projectForm [name=path]').fill('Test');page.locator('#projectConfirm').click()
                assert 'ruta absoluta' in page.locator('#projectDialog .dialog-error').inner_text()
                page.locator('#projectCreateMode').click();page.locator('#projectForm [name=name]').fill('Test');page.locator('#projectConfirm').click()
                page.wait_for_function("document.querySelector('#projectForm [name=path]').value=="+json.dumps(str(project))+" && !document.querySelector('#pathLabel').hidden")
                assert 'ya existe' in page.locator('#projectDialog .dialog-error').inner_text()
                page.locator('#projectConfirm').click();page.locator('#projectDialog').wait_for(state='hidden')
                assert page.evaluate("localStorage.getItem('xeProjectPath')")==str(project)
                assert not errors,errors
                print('Project dialog: relative path rejected, collision offers explicit open, existing project reopened',flush=True)
                browser.close();raise SystemExit(0)

            if os.environ.get('XE_SCRIPT_EDITOR_ONLY')=='1':
                import hashlib
                def menu_click(index,selector):
                    menu=page.locator('#menubar details').nth(index)
                    menu.locator('summary').click()
                    menu.locator(selector).click()
                def menu_scope(active):
                    assert page.evaluate('''active=>[...document.querySelectorAll('#menubar [data-workspace],#helpDialog [data-workspace]')].every(e=>e.hidden!==e.dataset.workspace.split(' ').includes(active))''',active)
                menu_scope('viewport')
                # about:blank is not a secure context in this bridge. Test the
                # same digest with the host only if Web Crypto is unavailable.
                if not page.evaluate('!!crypto.subtle'):
                    page.expose_function('__scriptDigest',lambda values:list(hashlib.sha256(bytes(values)).digest()))
                    page.evaluate("Object.defineProperty(crypto,'subtle',{value:{digest:async(name,bytes)=>Uint8Array.from(await __scriptDigest(Array.from(bytes))).buffer}})")
                folder=project/'assets'/'Scripts';folder.mkdir();file=folder/'Logic.js';file.write_text('import { Script } from "xactora";\nexport default class Logic extends Script {\n    onUpdate() {}\n}\n')
                (project/'assets'/'Notes.txt').write_text('plain text');scene=(project/'scenes/Main.json').read_bytes()
                page.locator('.workspaces [data-layer=scripteditor]').click();editor=page.locator('#scripteditor');editor.wait_for(state='visible')
                page.locator('[data-script-path="assets/Scripts"]').click();page.locator('[data-script-path="assets/Scripts/Logic.js"]').click()
                code=page.locator('#scriptText');page.wait_for_function("document.querySelector('#scriptName').value==='assets/Scripts/Logic.js'")
                assert not page.evaluate('__testEngine.running') and page.locator('#viewport').evaluate('el=>el.hidden&&el.inert') and page.locator('#settings').evaluate('el=>el.hidden&&el.inert')
                assert 'extends Script' in code.input_value();assert page.locator('.script-token-keyword').count()>0
                menu_scope('scripteditor')
                assert editor.locator('button[data-script-command],#scriptSave,#scriptCheck,.script-toolbar').count()==0
                assert page.locator('[data-script-path="assets/Scripts"] .script-icon-folder').count()==1
                assert page.locator('[data-script-path="assets/Scripts/Logic.js"] .script-icon-js').count()==1
                assert page.locator('[data-script-path="assets/Notes.txt"] .script-icon-file').count()==1
                # Readability in all themes: no inherited text shadow even in code, tree or suggestions.
                for theme in ['ice','matrix','graphite']:
                    page.evaluate("theme=>document.documentElement.dataset.theme=theme",theme)
                    assert editor.evaluate("el=>[el,...el.querySelectorAll('*')].every(node=>getComputedStyle(node).textShadow==='none')")
                page.evaluate("document.documentElement.dataset.theme='ice'")
                assert page.locator('.script-token-type').count()>0 and page.locator('.script-token-method').count()>0 and page.locator('.script-token-control').count()>0
                assert page.locator('.script-highlight').inner_text().rstrip('\n')==code.input_value().rstrip('\n')

                code.fill('this.actant.transform.');code.press('End');page.locator('#scriptCompletions').wait_for(state='visible')
                assert page.locator('#scriptCompletions .script-icon-property').count()>0 and page.locator('#scriptCompletions .script-icon-method').count()>0
                assert page.locator('#scriptCompletions').evaluate("el=>[el,...el.querySelectorAll('*')].every(node=>getComputedStyle(node).textShadow==='none')")
                code.press('Escape');menu_click(1,'[data-script-command=complete]');page.locator('#scriptCompletions').wait_for(state='visible')
                completion=page.locator('#scriptCompletions button').filter(has_text='setPosition(x, y, z)');completion.click();assert code.input_value()=='this.actant.transform.setPosition()'
                page.locator('.script-signature').wait_for(state='visible');assert 'setPosition(x, y, z)' in page.locator('.script-signature').inner_text()
                code.press('1');code.press(',');code.press('Space');page.wait_for_function("document.querySelector('.script-signature').textContent.includes('Parámetro 2')")
                code.fill('this.actant.transform.setPostion');code.press('End');page.locator('#scriptCompletions button').filter(has_text='Corregir').click();assert code.input_value()=='this.actant.transform.setPosition()'
                code.fill('');code.press('{');assert code.input_value()=='{}';code.press('Enter');assert code.input_value()=='{\n    \n}'
                invalid='export default class Logic {\n    onUpdate() { const = 1; }\n}';code.fill(invalid);menu_click(1,'#scriptCheck');page.locator('.script-footer .error').wait_for(state='visible');assert 'Unexpected' in page.locator('.script-footer .error').inner_text()
                valid='import { Script } from "xactora";\nexport default class Logic extends Script { onUpdate() { this.actant.transform.setPosition(1, 2, 3); } }\n';code.fill(valid);menu_click(1,'#scriptCheck');page.wait_for_function("document.querySelector('.script-footer').textContent.includes('Sintaxis correcta')")
                code.press('Control+s');page.wait_for_function("document.querySelector('#status').textContent.includes('Script guardado')");assert file.read_text()==valid
                unsaved=valid+'// unsaved\n';code.fill(unsaved);page.locator('.workspaces [data-layer=settings]').click();assert page.locator('#scriptText').count()==0 and not page.evaluate('__testEngine.running');menu_scope('settings')
                page.locator('.workspaces [data-layer=scripteditor]').click();code.wait_for();assert code.input_value()==unsaved
                page.locator('.workspaces [data-layer=viewport]').click();assert page.locator('#scriptText').count()==0 and page.evaluate('__testEngine.running');menu_scope('viewport')
                assert (project/'scenes/Main.json').read_bytes()==scene
                page.locator('.workspaces [data-layer=scripteditor]').click();assert code.input_value()==unsaved
                # Optimistic lock: an external change must never be overwritten.
                file.write_text('// external\n');menu_click(0,'#scriptSave');page.wait_for_function("document.querySelector('#status').textContent.includes('changed on disk')");assert file.read_text()=='// external\n'
                for i in range(4):
                    page.locator('.workspaces [data-layer=settings]').click();assert editor.locator('*').count()==0
                    page.locator('.workspaces [data-layer=scripteditor]').click();assert code.input_value()==unsaved
                page.once('dialog',lambda dialog:dialog.accept());page.locator('[data-script-path="assets/Scripts/Logic.js"]').click();page.wait_for_function("document.querySelector('#scriptText').value==='// external\\n'")
                # Preserve the file's BOM and CRLF convention across an edit.
                file.write_bytes(b'\xef\xbb\xbf// windows\r\n');page.locator('[data-script-path="assets/Scripts/Logic.js"]').click();page.wait_for_function("document.querySelector('#scriptText').value==='// windows\\n'")
                code.fill('// windows\n// edit\n');menu_click(0,'#scriptSave');page.wait_for_function("document.querySelector('#status').textContent.includes('Script guardado')");assert file.read_bytes()==b'\xef\xbb\xbf// windows\r\n// edit\r\n'
                many=project/'assets'/'Many';many.mkdir()
                for i in range(1000):(many/f'{i:04d}.txt').touch()
                menu_click(2,'[data-script-command=refresh]');page.locator('[data-script-path="assets/Many"]').click();page.wait_for_function("document.querySelector('[data-script-path=\"assets/Many\"]').getAttribute('aria-expanded')==='true'")
                assert page.locator('.script-tree [role=treeitem]').count()<120
                page.locator('[data-script-path="assets/Many"]').click();assert page.locator('.script-tree [data-script-path^="assets/Many/"]').count()==0
                # Menu undo/redo operates on the native code history, not the scene history.
                code.fill('// abc');code.press('End');code.press('x');assert code.input_value()=='// abcx'
                menu_click(1,'[data-script-command=undo]');assert code.input_value()=='// abc'
                menu_click(1,'[data-script-command=redo]');assert code.input_value()=='// abcx'
                # Open a loose JS through Archivo, without a second toolbar.
                loose=Path(tmp)/'Loose.js';loose.write_text('// loose\n')
                page.once('dialog',lambda dialog:dialog.accept())
                with page.expect_file_chooser() as chooser:
                    menu_click(0,'[data-script-command=open]')
                chooser.value.set_files(str(loose));page.wait_for_function("document.querySelector('#scriptText').value==='// loose\\n'")
                assert page.locator('#scriptName').input_value()=='Loose.js'
                # Real project text files, live diagnostics and guarded saves.
                for relative,initial in [('assets/config.json','{"nested": [1,2]}'),('index.html','<section><b>text</b></section>'),('assets/style.css','.a { color: red; }')]:
                    (project/relative).write_text(initial)
                menu_click(2,'[data-script-command=refresh]')
                for relative,language,bad,good,error_line in [
                    ('assets/config.json','JSON','{\n "x": [1,2],\n}','{\n "x": [1,2]\n}',3),
                    ('index.html','HTML','<div>\n<span>\n</div>','<div><span title="a>b">hello</span><script>throw Error("must not execute");</script></div>',3),
                    ('assets/style.css','CSS','.a {\n color red;\n}','.a { color: blue; }',2)
                ]:
                    page.locator(f'[data-script-path="{relative}"]').click()
                    page.wait_for_function('path=>document.querySelector("#scriptName").value===path',arg=relative)
                    assert language in page.locator('.script-footer').inner_text()
                    assert page.locator('[data-script-command=complete]').is_disabled()
                    code.fill(bad);page.locator('.script-footer .error').wait_for(state='visible')
                    assert page.locator('.script-error-line').inner_text()==str(error_line)
                    assert page.locator('.script-error-marker').is_visible()
                    code.fill(good);page.wait_for_function("!document.querySelector('.script-footer .error') && /Sintaxis correcta|Sin problemas detectados/.test(document.querySelector('.script-footer').textContent)")
                    assert not page.locator('.script-error-marker').is_visible()
                    assert page.locator('.script-highlight').inner_text().rstrip('\n')==good
                    code.evaluate('(el)=>{el.focus();el.setSelectionRange(0,0);el.dispatchEvent(new Event("select"));}')
                    if language in ['JSON','HTML']:assert page.locator('.script-bracket-match').count()==2
                    if language=='JSON':assert page.locator('.script-bracket-1').count()>=2
                    if language=='CSS':
                        code.fill('.a { color: not-a-color; }');page.locator('.script-footer .error').wait_for(state='visible');assert 'Valor no admitido' in page.locator('.script-footer .error').inner_text();code.fill(good)
                    assert page.locator('.script-breadcrumb.dirty').count()==1
                    code.press('Control+s');page.wait_for_function("!document.querySelector('.script-breadcrumb.dirty') && document.querySelector('#status').textContent.includes('Script guardado')")
                    assert (project/relative).read_text()==good
                page.locator('[data-script-path="assets/Scripts"]').click()
                page.locator('[data-script-path="assets/Scripts/Logic.js"]').click()
                page.wait_for_function("document.querySelector('#scriptName').value==='assets/Scripts/Logic.js'")
                code.fill('const x = { a: [fn(1)] };');page.wait_for_function("document.querySelector('.script-bracket-2')")
                code.evaluate('(el)=>{el.focus();const p=el.value.indexOf("{");el.setSelectionRange(p,p);el.dispatchEvent(new Event("select"));}')
                assert page.locator('.script-bracket-match').count()==2
                code.fill('const valid = 1;\nconst = 2;');page.locator('.script-footer .error').wait_for(state='visible');assert page.locator('.script-error-line').inner_text()=='2'
                code.fill('const valid = 1;\nconst fixed = 2;');page.wait_for_function("document.querySelector('.script-footer').textContent.includes('Sintaxis correcta')")
                assert page.locator('.script-error-line').count()==0
                assert (project/'scenes/Main.json').read_bytes()==scene
                assert not errors,errors
                # All admitted file extensions open as editable documents.
                (project/'README.md').write_text('# Project\n')
                menu_click(2,'[data-script-command=refresh]')
                for relative,good in [('assets/Notes.txt','plain { text [\n'),('README.md','# Notes\n- item [\n')]:
                    page.once('dialog',lambda dialog:dialog.accept()) if page.locator('.script-breadcrumb.dirty').count() else None
                    page.locator(f'[data-script-path="{relative}"]').click();page.wait_for_function('p=>document.querySelector("#scriptName").value===p',arg=relative)
                    assert not code.evaluate('el=>el.readOnly');assert page.locator('[data-script-command=check]').is_disabled()
                    code.fill(good);code.press('Control+s');page.wait_for_function("!document.querySelector('.script-breadcrumb.dirty') && document.querySelector('#status').textContent.includes('Script guardado')")
                    assert (project/relative).read_text()==good
                page.locator('[data-script-path="scenes"]').click();page.locator('[data-script-path="scenes/Main.json"]').click()
                page.wait_for_function("document.querySelector('#scriptName').value==='scenes/Main.json'")
                assert not code.evaluate('el=>el.readOnly')
                draft=json.loads(code.input_value());draft['entities'][draft['root']]['name']='Edited from Scripts'
                code.fill(json.dumps(draft));code.press('Control+s');page.wait_for_function("!document.querySelector('.script-breadcrumb.dirty') && document.querySelector('#status').textContent.includes('Script guardado')")
                assert json.loads((project/'scenes/Main.json').read_text())['entities'][draft['root']]['name']=='Edited from Scripts'
                page.locator('.workspaces [data-layer=viewport]').click();assert page.evaluate('__testEngine.running');assert 'Edited from Scripts' in page.locator('#tree').inner_text()
                assert not errors,errors
                # Dependency marker reacts to assignment and Undo/Redo, without
                # navigating away from the current asset folder or refreshing it.
                page.locator('#newAsset').click();page.locator('#assetForm [name=kind]').select_option('script');page.locator('#assetForm [name=name]').fill('Badge');page.locator('#assetForm [type=submit]').click();page.locator('#assetDialog').wait_for(state='hidden')
                badge_asset=page.locator('#assets [data-asset-path="Badge.js"]');badge_asset.wait_for();badge_id=badge_asset.get_attribute('data-asset-id')
                assert badge_asset.locator('.asset-linked').count()==0
                page.locator('#tree .tree-label').filter(has_text='Cube').first.click()
                section=page.locator('#inspector section[data-section="Añadir componente"]')

                section.locator('select').select_option('script');section.locator('button').click();page.locator('#savingIndicator').wait_for(state='hidden')
                page.locator('#inspector [data-script-id]').click();page.locator('#materialDialog').wait_for(state='visible');page.locator(f'#materialChoices button[data-id="{badge_id}"]').click();page.locator('#applyMaterial').click();page.locator('#materialDialog').wait_for(state='hidden')
                badge_asset.locator('.asset-linked').wait_for();assert 'Script asignado' in badge_asset.get_attribute('title')
                menu_click(1,'#undo');badge_asset.locator('.asset-linked').wait_for(state='detached')
                menu_click(1,'#redo');badge_asset.locator('.asset-linked').wait_for();assert not errors,errors
                print('Script editor DOM: contextual menus, no text glow, icons, native undo/redo, loose JS, multi-language disk editing, live diagnostics, matched delimiters, tree, real disk including scene reload and Markdown/TXT, live script dependency badge, contextual completions, parameters, typo, indentation, parser, hash conflict, mutually exclusive workspaces, repeated unmount and draft preservation PASS',flush=True)
                browser.close();raise SystemExit(0)
            if os.environ.get('XE_VIEWPORT_UI_ONLY')=='1':
                page.locator('#savingIndicator').wait_for(state='hidden')
                authored=(project/'scenes/Main.json').read_bytes()
                page.locator('#tree .tree-label').filter(has_text='Cursor').click()
                cursor=page.locator('#inspector label').filter(has_text='Mostrar cursor en viewport').locator('input')
                assert cursor.is_checked() and cursor.is_enabled()
                page.locator('#icons').click();assert cursor.is_checked() and cursor.is_disabled()
                page.wait_for_function("!__testEngine.renderer.gizmos.handles.length&&!__testEngine.renderer.gizmos.targets.some(t=>t.actant===__testEngine.renderer.gizmos.cursor)")
                assert page.evaluate("JSON.parse(localStorage.getItem('xePreferences')).cursorVisible===true")
                page.locator('.workspaces [data-layer=settings]').click()
                page.locator('#settingsGroups button').filter(has_text='Gizmos').click()
                assert page.locator('[name=cursorVisible]').is_disabled() and page.locator('[name=cursorVisible]').is_checked()
                page.locator('.workspaces [data-layer=viewport]').click();page.locator('#icons').click()
                assert cursor.is_enabled() and cursor.is_checked()
                page.wait_for_function("__testEngine.renderer.gizmos.targets.some(t=>t.actant===__testEngine.renderer.gizmos.cursor)")
                cursor.uncheck();page.locator('#icons').click();assert cursor.is_disabled() and not cursor.is_checked()
                page.locator('#icons').click();assert cursor.is_enabled() and not cursor.is_checked();cursor.check()
                print('Cursor master gate PASS',flush=True)
                page.evaluate("()=>{Object.defineProperty(performance,'memory',{configurable:true,value:{usedJSHeapSize:123*1048576}});__testEngine.frameTimeMs=20;}")
                page.wait_for_function("document.querySelector('#statVRAM').textContent!=='—'&&document.querySelector('#statHeap').textContent==='123.00 MiB'&&document.querySelector('#statFPS').textContent==='50'")
                assert page.locator('#statVRAM').inner_text()==page.evaluate("()=>{const n=__testEngine.renderer.resources.bytes;return n>=1048576?(n/1048576).toFixed(2)+' MiB':n>=1024?(n/1024).toFixed(1)+' KiB':n+' B'}")
                page.evaluate("Object.defineProperty(performance,'memory',{configurable:true,value:undefined})");page.wait_for_function("document.querySelector('#statHeap').textContent==='—'")
                stats=page.locator('#viewStats');old=stats.bounding_box()
                def drag(el,dx,dy):
                    r=el.bounding_box();x=r['x']+10;y=r['y']+10;page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+dx,y+dy,steps=8);page.mouse.up()
                drag(stats,-100,30);moved=stats.bounding_box();assert moved['x']<old['x']-80 and moved['y']>old['y']+20,(old,moved)
                stats.dblclick(position={'x':10,'y':10});assert stats.get_attribute('data-compact') is not None
                assert stats.locator('dt:visible').count()==1 and stats.locator('dd:visible').count()==1 and stats.bounding_box()['height']<moved['height']
                stats.dblclick(position={'x':10,'y':10});assert stats.locator('dt:visible').count()==7
                drag(stats,2000,2000)
                def stats_inside():
                    b=page.locator('.canvas-container').bounding_box();r=stats.bounding_box();return r['x']>=b['x']-1 and r['y']>=b['y']-1 and r['x']+r['width']<=b['x']+b['width']+1 and r['y']+r['height']<=b['y']+b['height']+1
                assert stats_inside();page.set_viewport_size({'width':1280,'height':720});page.wait_for_timeout(200);assert stats_inside()
                page.locator('#expandView').click();page.wait_for_timeout(100);assert stats_inside();page.locator('#expandView').click()
                page.locator('#closeStats').click();stats.wait_for(state='hidden');page.locator('#toggleStats').evaluate('el=>el.click()');stats.wait_for(state='visible');assert stats_inside()
                print('Viewport memory, drag, clamp, collapse PASS',flush=True)
                assert page.locator('#gamePlay').evaluate("el=>el.nextElementSibling.id==='gameDestination'&&!!el.closest('#toolbarEdit')")
                assert page.locator('#gameProfiler, #gameAspect').count()==0 and not page.locator('#toolbargame').is_visible()
                menu=page.locator('#gameDestinationMenu');page.locator('#gameDestination').click();menu.wait_for()
                assert menu.locator('input:checked').input_value()=='viewport' and menu.locator('.destination-check:visible').count()==1
                menu.locator('label').filter(has_text='Play en nueva pestaña').click();menu.wait_for(state='hidden')
                assert menu.locator('input:checked').input_value()=='tab' and page.locator('#gamePreviewFrame').count()==0
                page.locator('#gameDestination').click();menu.wait_for();assert menu.locator('.destination-check:visible').count()==1
                menu.locator('label').filter(has_text='Play en viewport').click();assert menu.locator('input:checked').input_value()=='viewport'
                print('Destination menu PASS',flush=True)
                page.evaluate("()=>{window.__profileReads=0;__testEngine.renderer.measureGeometry=async()=>{__profileReads++;return {registeredInstances:17,visibleInstances:12,submittedTriangles:1234};};}")
                page.locator('#menubar summary').nth(2).click();page.locator('#profiler').click();dialog=page.locator('#profilerDialog');dialog.wait_for()
                assert not dialog.evaluate("el=>el.matches(':modal')") and '1234' in dialog.inner_text()
                assert dialog.locator('#compareFrameQueue, #frameQueueLimit').count()==0 and 'Envíos pendientes' in dialog.inner_text()
                old=dialog.bounding_box();drag(page.locator('#profilerHeader'),-70,40);new=dialog.bounding_box();assert new['x']<old['x']-50 and abs(new['y']-min(old['y']+40,page.viewport_size['height']-new['height']))<2,(old,new)
                page.locator('#tree .tree-label').filter(has_text='Floor').click();assert dialog.is_visible()
                dialog.locator('#refreshProfiler').click();page.wait_for_function('__profileReads===2')
                dialog.get_by_role('button',name='Cerrar').click();dialog.wait_for(state='hidden')
                assert (project/'scenes/Main.json').read_bytes()==authored
                assert not errors,errors
                print('Nonmodal profiler, refresh, drag, no scene write PASS',flush=True)
                browser.close();raise SystemExit(0)

            if os.environ.get('XE_PACKAGED_PLAY_ONLY')=='1':
                # Browser network navigation is blocked by the harness; test the
                # real editor DOM and real project HTTP service, not the child load.
                page.locator('#savingIndicator').wait_for(state='hidden')
                authored=(project/'scenes/Main.json').read_bytes()
                assert page.locator('#gameDestinationMenu input:checked').input_value()=='viewport'
                assert page.locator('#gameExecution, #gameDestinationMenu input[value=registered], #gameExportForm [name=execution]').count()==0
                assert page.locator('#gameProfiler, #gameAspect').count()==0 and not page.locator('#toolbargame').is_visible()
                page.locator('.workspaces [data-layer=settings]').click();page.locator('#settingsGroups button').get_by_text('Viewport',exact=True).click()
                page.locator('[name=gameResolution]').select_option('640x360')
                assert page.evaluate("JSON.parse(localStorage.getItem('xePreferences')).gameResolution==='640x360'")
                page.locator('.workspaces [data-layer=viewport]').click()
                page.locator('[data-tree-tab=scenes]').click();page.locator('#sceneList [data-project-node]').click();page.locator('[data-project-setting=resolution]').select_option('360x640');page.locator('#savingIndicator').wait_for(state='hidden');page.locator('[data-tree-tab=hierarchy]').click()
                page.locator('#gamePlay').click();frame=page.locator('#gamePreviewFrame');frame.wait_for()
                url=frame.get_attribute('src');assert url.startswith('http://127.0.0.1:') and url.endswith('?preview=1&embedded=1')
                assert frame.get_attribute('sandbox')=='allow-scripts allow-same-origin allow-pointer-lock'
                from urllib.parse import urljoin
                with urllib.request.urlopen(urljoin(url,'game.json'),timeout=10) as response: manifest=json.load(response)
                assert manifest['version']==2 and 'execution' not in manifest['settings'] and manifest['settings']['resolution']==[360,640]
                assert not page.evaluate('__testEngine.running');assert page.locator('#gamePlay').is_disabled();assert not page.locator('#gameStop').is_disabled()
                assert page.locator('#sceneCanvas').evaluate("el=>getComputedStyle(el).visibility")=='hidden'
                assert page.locator('#toolbargame').is_visible() and not page.locator('#toolbarEdit').is_visible()
                assert page.locator('#viewport').get_attribute('data-game')=='loading'
                assert page.locator('#gameResume').is_disabled() and page.locator('#gameStep').is_disabled() and page.locator('#gameInspect').is_disabled()
                page.locator('#profiler').evaluate('el=>el.click()');assert not page.locator('#profilerDialog').is_visible()
                assert page.evaluate("()=>['header','#panelactant','#panelatributes','#assetPanel','#toolbarEdit'].every(s=>document.querySelector(s).inert)")
                assert page.evaluate("()=>['#splitLeft','#splitRight','#splitAssets'].every(s=>!document.querySelector(s).inert)")
                # Resize the isolated iframe without activating authored controls.
                before=frame.bounding_box()
                for selector,dx,dy in [('#splitLeft',-60,0),('#splitRight',60,0),('#splitAssets',0,60)]:
                    box=page.locator(selector).bounding_box();x=box['x']+box['width']/2;y=box['y']+box['height']/2
                    page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+dx,y+dy,steps=5);page.mouse.up()
                after=frame.bounding_box();assert after['width']>before['width'] and after['height']>before['height'],(before,after)
                assert frame.get_attribute('src')==url and not page.evaluate('__testEngine.running')
                assert page.locator('header').evaluate("el=>getComputedStyle(el).filter==='grayscale(1)'&&Number(getComputedStyle(el).opacity)<1")
                assert page.locator('#panelvieport').evaluate("el=>parseFloat(getComputedStyle(el).borderTopWidth)===3")
                before=frame.bounding_box();page.locator('#expandGameView').click();assert page.locator('#viewport').evaluate("el=>el.classList.contains('expanded')")
                assert frame.bounding_box()['width']>before['width'] and page.locator('#gameStop').is_visible() and page.locator('#expandGameView').get_attribute('aria-pressed')=='true'
                page.locator('#expandGameView').click();assert not page.locator('#viewport').evaluate("el=>el.classList.contains('expanded')")
                assert frame.get_attribute('src')==url and not page.evaluate('__testEngine.running')
                # Synthetic messages exercise the allowlist only; they do not
                # certify cross-origin browser transport or WebGPU.
                page.evaluate("()=>{const f=document.querySelector('#gamePreviewFrame');dispatchEvent(new MessageEvent('message',{origin:'https://wrong.invalid',source:f.contentWindow,data:{type:'xe-preview-state',state:'playing'}}))}")
                assert page.locator('#gamePause').is_disabled()
                page.evaluate("()=>{const f=document.querySelector('#gamePreviewFrame');dispatchEvent(new MessageEvent('message',{origin:new URL(f.src).origin,source:f.contentWindow,data:{type:'xe-preview-state',state:'playing'}}))}")
                assert not page.locator('#gamePause').is_disabled();assert frame.evaluate('el=>document.activeElement===el')
                page.evaluate("()=>{const f=document.querySelector('#gamePreviewFrame');dispatchEvent(new MessageEvent('message',{origin:new URL(f.src).origin,source:f.contentWindow,data:{type:'xe-preview-state',state:'paused'}}))}")
                assert page.locator('#gameResume').is_enabled() and page.locator('#gameStep').is_enabled() and page.locator('#gameInspect').is_enabled() and page.locator('#gamePause').is_disabled()
                assert page.locator('#viewport').get_attribute('data-game')=='paused'
                page.evaluate("()=>{const f=document.querySelector('#gamePreviewFrame');dispatchEvent(new MessageEvent('message',{origin:new URL(f.src).origin,source:f.contentWindow,data:{type:'xe-preview-state',state:'invalid'}}))}")
                assert page.locator('#viewport').get_attribute('data-game')=='paused'
                page.evaluate("()=>{const f=document.querySelector('#gamePreviewFrame');dispatchEvent(new MessageEvent('message',{origin:new URL(f.src).origin,source:f.contentWindow,data:{type:'xe-preview-state',state:'error',error:'Fixture runtime error'}}))}")
                assert page.locator('#status').inner_text().endswith('Fixture runtime error')
                assert page.locator('#viewport').get_attribute('data-game')=='error'
                assert page.locator('#gameResume').is_disabled() and page.locator('#gamePause').is_disabled() and page.locator('#gameStep').is_disabled() and page.locator('#gameInspect').is_disabled() and page.locator('#gameStop').is_enabled()
                page.locator('#expandGameView').click();page.locator('#gameStop').click();frame.wait_for(state='detached');page.wait_for_function('__testEngine.running');assert (project/'scenes/Main.json').read_bytes()==authored
                assert not page.locator('#toolbargame').is_visible() and page.locator('#toolbarEdit').is_visible() and page.locator('#expandView').get_attribute('aria-pressed')=='true'
                assert page.evaluate("()=>['header','#panelactant','#panelatributes','#assetPanel','#splitLeft','#splitRight','#splitAssets','#toolbarEdit'].every(s=>!document.querySelector(s).inert)")
                page.locator('#expandView').click();assert not page.locator('#viewport').evaluate("el=>el.classList.contains('expanded')")
                page.evaluate("()=>{window.open=()=>({closed:false,opener:{},location:{replace:url=>window.__previewTabURL=url},close(){}})}")
                page.locator('#gameDestination').click();page.locator('#gameDestinationMenu label').filter(has_text='Play en nueva pestaña').click();assert page.locator('#gameDestinationMenu input:checked').input_value()=='tab';page.locator('#gamePlay').click();page.wait_for_function('!!window.__previewTabURL')
                tab_url=page.evaluate('__previewTabURL');assert tab_url.endswith('?preview=1') and page.evaluate('__testEngine.running')
                from urllib.parse import urlsplit
                parts=urlsplit(tab_url);origin=f'{parts.scheme}://{parts.netloc}'
                with urllib.request.urlopen(urllib.request.Request(origin+'/__preview/close',data=b'',headers={'Origin':origin}),timeout=10) as response:assert response.status==204
                assert (project/'scenes/Main.json').read_bytes()==authored;assert not errors,errors
                print('Packaged Play DOM: real package RPC, settings resolution, toolbar swap, inert panels, game border, three panel splitters, maximize/restore, message allowlist, Stop, restored editor, tab destination and unchanged authored file passed; navigation simulated',flush=True)
                browser.close();raise SystemExit(0)
            if os.environ.get('XE_COMPONENT_CLIPBOARD_ONLY')=='1':
                page.locator('#newAsset').click();page.locator('#assetForm [name=kind]').select_option('material');page.locator('#assetForm [name=name]').fill('Clipboard');page.locator('#assetForm [type=submit]').click();page.locator('#assetDialog').wait_for(state='hidden')
                material_id=next(k for k,v in json.loads((project/'Test.xac').read_text())['assets'].items() if v=='Clipboard.mat')
                page.locator('#tree .tree-label').filter(has_text='Cube').first.click();source=page.locator('#tree .tree-row.selected').get_attribute('data-guid')
                page.locator('#inspector [data-material-id] + button[data-icon=open-project]').click();page.locator('#materialDialog').wait_for(state='visible');page.locator(f'#materialChoices button[data-id="{material_id}"]').click();page.locator('#applyMaterial').click();page.locator('#materialDialog').wait_for(state='hidden');page.locator('#savingIndicator').wait_for(state='hidden')
                page.evaluate('id=>{window.__copiedMaterial=__testEngine.world.guids.get(id).getComponent("render").material;}',source)
                page.locator('#inspector [data-copy-component="render"]').click();paste=page.locator('#inspector details[data-section=render] summary [data-paste-component="render"]');assert paste.is_enabled();paste.click();page.locator('#savingIndicator').wait_for(state='hidden')
                original=(project/'scenes/Main.json').read_bytes()
                page.evaluate("window.prompt=()=> 'ClipboardScene'");page.locator('[data-tree-tab=scenes]').click();page.locator('#addScene').click();page.wait_for_function("document.querySelector('#status').textContent.includes('ClipboardScene')");page.locator('[data-tree-tab=hierarchy]').click()
                page.wait_for_function('()=>!__testEngine.renderer.materials.has(window.__copiedMaterial)')
                target=page.locator('#tree .tree-row.selected').get_attribute('data-guid');target_path=project/'scenes/ClipboardScene.json';before=target_path.read_bytes()
                page.locator('#inspector [data-paste-component="render"]').click();page.wait_for_function('id=>!!__testEngine.world.guids.get(id).getComponent("render")',arg=target);page.locator('#savingIndicator').wait_for(state='hidden')
                assert json.loads(target_path.read_text())['entities'][target]['components']['render']['material']==material_id
                assert page.evaluate('id=>{const m=__testEngine.world.guids.get(id).getComponent("render").material;return m!==window.__copiedMaterial&&__testEngine.renderer.materials.has(m);}',target)
                assert (project/'scenes/Main.json').read_bytes()==original
                page.keyboard.press('Control+z');page.locator('#savingIndicator').wait_for(state='hidden');assert target_path.read_bytes()==before
                assert not errors,errors;print('Component clipboard cross-scene: old material released, lazy reload by GUID, source disk unchanged and Undo passed',flush=True);browser.close();raise SystemExit(0)
            if os.environ.get('XE_COMMON_REFERENCES_ONLY')=='1':
                scene_path=project/'scenes/Main.json'
                def row(id):return page.locator(f'#tree .tree-row[data-guid="{id}"] .tree-label')
                def select_pair(a,b):
                    row(a).click();page.wait_for_function('id=>{const rows=document.querySelectorAll("#tree .tree-row.selected");return rows.length===1&&rows[0].dataset.guid===id}',arg=a);row(b).click(modifiers=['Control']);page.wait_for_function('()=>document.querySelectorAll("#tree .tree-row.selected").length===2')
                def guid(name):return page.locator('#tree .tree-row').filter(has_text=name).first.get_attribute('data-guid')
                def choose(selector,id):
                    page.locator('#inspector '+selector+(' + button[data-icon=open-project]' if selector in ('[data-mesh-id]','[data-material-id]') else '')).click();page.locator('#materialDialog').wait_for(state='visible')
                    page.locator(f'#materialChoices button[data-id="{id}"]').click();page.locator('#applyMaterial').click();page.locator('#materialDialog').wait_for(state='hidden');page.locator('#savingIndicator').wait_for(state='hidden')
                def drop_asset(id,selector):
                    source=page.locator(f'#assets [data-asset-id="{id}"]');target=page.locator('#inspector '+selector)
                    source.wait_for();assert source.get_attribute('draggable')=='true'
                    transfer=page.evaluate_handle('new DataTransfer()')
                    source.dispatch_event('dragstart',{'dataTransfer':transfer})
                    target.dispatch_event('dragover',{'dataTransfer':transfer})
                    target.dispatch_event('drop',{'dataTransfer':transfer});transfer.dispose()
                def add_component(type):
                    panel=page.locator('#inspector section[data-section="Añadir componente"]')

                    panel.locator('select').select_option(type);panel.locator('button').click();page.locator('#savingIndicator').wait_for(state='hidden')
                def values(ids,type,key):return [json.loads(scene_path.read_text())['entities'][id]['components'][type].get(key) for id in ids]
                def undo_to(before):
                    page.locator('#menubar summary').nth(1).click();page.locator('#undo').click()
                    # Explicit menu action drains speculative previews before committing.
                    for _ in range(200):
                        if scene_path.read_bytes()==before:break
                        page.wait_for_timeout(25)
                    page.locator('#savingIndicator').wait_for(state='hidden');assert scene_path.read_bytes()==before,[(k,json.loads(before).get(k),v) for k,v in json.loads(scene_path.read_bytes()).items() if json.loads(before).get(k)!=v]
                cube,sphere=guid('Cube'),guid('Sphere');ids=[cube,sphere]
                select_pair(*ids);before=scene_path.read_bytes();assert page.locator('#inspector [data-mesh-id]').inner_text()=='Valores distintos'
                choose('[data-mesh-id]','box');assert values(ids,'render','mesh')==['box','box'] and page.locator('#tree .tree-row.selected').count()==2;undo_to(before)
                page.locator('#newAsset').click();page.locator('#assetForm [name=kind]').select_option('material');page.locator('#assetForm [name=name]').fill('Shared');page.locator('#assetForm [type=submit]').click();page.locator('#assetDialog').wait_for(state='hidden')
                material=next(k for k,v in json.loads((project/'Test.xac').read_text())['assets'].items() if v=='Shared.mat')
                select_pair(*ids);before=scene_path.read_bytes();choose('[data-material-id]',material);assert values(ids,'render','material')==[material,material]
                assert page.evaluate('ids=>{const [a,b]=ids.map(id=>__testEngine.world.guids.get(id).getComponent("render"));return a.material===b.material&&a.mesh!==b.mesh}',ids);undo_to(before)
                before=scene_path.read_bytes();drop_asset(material,'[data-mesh-id]');assert scene_path.read_bytes()==before and not page.locator('#materialDialog').is_visible()
                # Real browser drag from the asset row, not a direct call to the assignment function.
                page.locator(f'#assets [data-asset-id="{material}"]').drag_to(page.locator('#inspector [data-material-id]'))
                page.wait_for_function('id=>document.querySelector("#inspector [data-material-id]")?.dataset.materialId===id',arg=material)
                page.locator('#savingIndicator').wait_for(state='hidden');assert values(ids,'render','material')==[material,material];undo_to(before)
                row(cube).click();choose('[data-material-id]',material);select_pair(*ids);before=scene_path.read_bytes()
                page.locator('#inspector [data-material-id] + button[data-icon=open-project]').click();page.locator('#materialDialog').wait_for(state='visible');assert page.locator('#applyMaterial').is_disabled();page.locator('#cancelMaterial').click();page.locator('#materialDialog').wait_for(state='hidden');assert scene_path.read_bytes()==before
                choose('[data-material-id]',material);assert values(ids,'render','material')==[material,material];undo_to(before)
                with page.expect_file_chooser() as chooser:page.locator('#importAssets').click()
                chooser.value.set_files(str(root/'editor/audits/assets/lod-sample.glb'));page.locator('#assets .asset-item').filter(has_text='lod-sample').wait_for();assert (project/'assets/lod-sample/lod-sample.glb').is_file()
                page.wait_for_function("document.querySelector('#status').textContent==='Assets importados: 1/1'")
                before=scene_path.read_bytes();picker=page.locator('#inspector button[data-icon=open-project][aria-label="Elegir modelo del proyecto…"]')
                model=next(k for k,v in json.loads((project/'Test.xac').read_text())['assets'].items() if v=='lod-sample/lod-sample.glb')
                page.locator('#assets .asset-item').filter(has_text='lod-sample').dblclick()
                select_pair(*ids)
                for use_drop,cancel in [(False,True),(False,False),(True,True),(True,False)]:
                    if use_drop:drop_asset(model,'[data-mesh-id]')
                    else:picker.click()
                    page.locator('#materialDialog').wait_for(state='visible');assert page.locator('#materialChoices [aria-pressed=true]').get_attribute('data-id')==model;page.locator('#applyMaterial').click();page.wait_for_function("document.querySelector('#materialDialog h2').textContent.includes('Elegir malla')")
                    if cancel:
                        page.locator('#cancelMaterial').click();page.locator('#materialDialog').wait_for(state='hidden');assert scene_path.read_bytes()==before
                    else:
                        mesh=page.locator('#materialChoices [aria-pressed=true]').get_attribute('data-id');page.locator('#applyMaterial').click();page.locator('#materialDialog').wait_for(state='hidden');page.locator('#savingIndicator').wait_for(state='hidden');assert values(ids,'render','mesh')==[mesh,mesh]
                        assert page.evaluate('ids=>{const [a,b]=ids.map(id=>__testEngine.world.guids.get(id).getComponent("render"));return a.mesh===b.mesh&&a.material!==b.material}',ids);undo_to(before)
                descriptor=page.locator('#assets [data-asset-path$=".mesh.json"]').first
                descriptor.drag_to(page.locator('#inspector [data-mesh-id]'))
                page.wait_for_function('id=>document.querySelector("#inspector [data-mesh-id]")?.dataset.meshId===id',arg=mesh)
                page.locator('#savingIndicator').wait_for(state='hidden');assert values(ids,'render','mesh')==[mesh,mesh] and not page.locator('#materialDialog').is_visible();undo_to(before)
                # A spoofed descriptor MIME must not turn a different file type into a mesh.
                page.evaluate("""id=>{const data=new DataTransfer();data.setData('application/x-webgpu-meshdescriptor',id);document.querySelector('#inspector [data-mesh-id]').dispatchEvent(new DragEvent('drop',{dataTransfer:data,bubbles:true,cancelable:true}));}""",material)
                page.wait_for_function("document.querySelector('#status').textContent==='Invalid model descriptor'");assert scene_path.read_bytes()==before
                page.locator('#assetUp').dblclick()
                # Build a GLB with two mesh descriptors, one with two primitives, from the existing fixture.
                binary=(root/'editor/audits/assets/lod-sample.glb').read_bytes();length=struct.unpack_from('<I',binary,12)[0];doc=json.loads(binary[20:20+length]);tail=binary[20+length:]
                primitive=doc['meshes'][0]['primitives'][0];doc['meshes'].append({'primitives':[primitive,primitive]});doc['nodes'][1]['mesh']=1
                raw=json.dumps(doc,separators=(',',':')).encode();raw+=b' '*(-len(raw)%4);fixture=struct.pack('<III',0x46546c67,2,20+len(raw)+len(tail))+struct.pack('<II',len(raw),0x4e4f534a)+raw+tail
                with page.expect_file_chooser() as chooser:page.locator('#importAssets').click()
                chooser.value.set_files({'name':'multi.glb','mimeType':'model/gltf-binary','buffer':fixture});page.wait_for_function("document.querySelector('#status').textContent==='Assets importados: 1/1'")
                registry=json.loads((project/'Test.xac').read_text())['assets'];model_id=next(k for k,v in registry.items() if v=='multi/multi.glb')
                descriptor_id=next(k for k,v in registry.items() if v.startswith('multi/') and v.endswith('.mesh.json') and json.loads((project/'assets'/v).read_text())['index']==1)
                page.locator('#assets .asset-item').filter(has_text='multi').dblclick();select_pair(*ids);before=scene_path.read_bytes()
                for cancel in [True,False]:
                    drop_asset(descriptor_id,'[data-mesh-id]');page.locator('#materialDialog').wait_for(state='visible')
                    choices=page.locator('#materialChoices button[data-id]');assert choices.count()==2
                    assert set(choices.evaluate_all('els=>els.map(el=>el.dataset.id)'))=={model_id+':mesh:1',model_id+':mesh:2'}
                    if cancel:
                        page.locator('#cancelMaterial').click();page.locator('#materialDialog').wait_for(state='hidden');assert scene_path.read_bytes()==before
                    else:
                        choices.nth(1).click();page.locator('#applyMaterial').click();page.locator('#materialDialog').wait_for(state='hidden');page.locator('#savingIndicator').wait_for(state='hidden');assert values(ids,'render','mesh')==[model_id+':mesh:2']*2;undo_to(before)
                page.locator('#assetUp').dblclick()
                samples=bytes(1600);wav=b'RIFF'+struct.pack('<I',36+len(samples))+b'WAVEfmt '+struct.pack('<IHHIIHH',16,1,1,8000,16000,2,16)+b'data'+struct.pack('<I',len(samples))+samples
                with page.expect_file_chooser() as chooser:page.locator('#importAssets').click()
                chooser.value.set_files([{'name':'shared.wav','mimeType':'audio/wav','buffer':wav},{'name':'shared.js','mimeType':'text/javascript','buffer':b'globalThis.__sharedScriptExecuted=true'}]);page.locator('#assets .asset-item').filter(has_text='shared.wav').wait_for();page.locator('#assets .asset-item').filter(has_text='shared.js').wait_for()
                page.wait_for_function("document.querySelector('#status').textContent==='Assets importados: 2/2'")
                registry=json.loads((project/'Test.xac').read_text())['assets']
                for type,key,ext,selector in [('audioSource','clip','wav','[data-audio-id]'),('script','asset','js','[data-script-id]')]:
                    ref=next(k for k,v in registry.items() if v=='shared.'+ext)
                    select_pair(*ids);add_component(type);before=scene_path.read_bytes();drop_asset(ref,selector)
                    page.wait_for_function('([selector,id])=>document.querySelector("#inspector "+selector)?.getAttribute(selector.slice(1,-1))===id',arg=[selector,ref]);page.locator('#savingIndicator').wait_for(state='hidden');assert values(ids,type,key)==[ref,ref];undo_to(before)
                    choose(selector,ref);assert values(ids,type,key)==[ref,ref];undo_to(before)
                    row(cube).click();choose(selector,ref);select_pair(*ids);before=scene_path.read_bytes();page.locator('#inspector '+selector+(' + button[data-icon=open-project]' if selector in ('[data-mesh-id]','[data-material-id]') else '')).click();page.locator('#materialDialog').wait_for(state='visible');assert page.locator('#applyMaterial').is_disabled();page.locator('#cancelMaterial').click();page.locator('#materialDialog').wait_for(state='hidden');assert scene_path.read_bytes()==before
                    choose(selector,ref);assert values(ids,type,key)==[ref,ref];undo_to(before)
                assert page.evaluate('()=>!window.__sharedScriptExecuted&&__testEngine.audio.context===null')
                first=guid('Camera');root_id=json.loads(scene_path.read_text())['root'];row(root_id).click();page.locator('#primitiveMenu').click();page.locator('#create-camera').click();page.locator('#savingIndicator').wait_for(state='hidden');second=page.locator('#tree .tree-row.selected').get_attribute('data-guid');assert first!=second
                select_pair(first,second);add_component('cameraController');page.locator('#inspector details[data-section="cameraController"] label').filter(has_text='mode').locator('select').select_option('thirdPerson');page.locator('#savingIndicator').wait_for(state='hidden');before=scene_path.read_bytes()
                page.locator('#inspector [data-target-id]').click();page.locator('#materialDialog').wait_for(state='visible');assert not page.locator(f'#materialChoices button[data-id="{first}"]').count() and not page.locator(f'#materialChoices button[data-id="{second}"]').count();page.locator(f'#materialChoices button[data-id="{cube}"]').click();page.locator('#applyMaterial').click();page.locator('#materialDialog').wait_for(state='hidden');page.locator('#savingIndicator').wait_for(state='hidden');assert values([first,second],'cameraController','target')==[cube,cube];undo_to(before)
                def reset(field):
                    field.click(button='right');page.get_by_role('menuitem',name='Restablecer valor sugerido').click();page.locator('#savingIndicator').wait_for(state='hidden')
                def set_number(field,n):
                    field.fill(str(n));field.press('Tab');page.locator('#savingIndicator').wait_for(state='hidden')
                def fov():return page.locator('#inspector details[data-section="camera"] label').filter(has_text='fov').locator('input')
                row(first).click();set_number(fov(),75);row(second).click();set_number(fov(),90);select_pair(first,second)
                before=scene_path.read_bytes();reset(fov());assert values([first,second],'camera','fov')==[60,60];undo_to(before)
                def pos(axis):return page.locator('#inspector details[data-section="Transform"] .vector').first.locator('input').nth(axis)
                row(cube).click();set_number(pos(0),3);set_number(pos(1),4);row(sphere).click();set_number(pos(0),5);set_number(pos(1),6);select_pair(*ids)
                before=scene_path.read_bytes();reset(pos(0));assert page.evaluate('ids=>ids.map(id=>Array.from(__testEngine.world.guids.get(id).transform.position).slice(0,2))',ids)==[[0,4],[0,6]]
                # Reset restores field focus; Ctrl+Z inside a number input is native text undo.
                undo_to(before)
                assert not errors,errors;print('Common references & properties DOM: picker and drag/drop, shared identity, GLB load/cancel, descriptor direct/filtered/rejected, lazy audio/script, camera exclusion, mixed FOV and TRS axis reset, byte-exact Undo passed',flush=True);browser.close();raise SystemExit(0)
            # Viewport pose: real navigation events, one small request per gesture/burst,
            # no history, and restore after restarting the browser.
            view_path=project/'scenes/Main.json';original_scene=json.loads(view_path.read_text())
            pose_js="()=>({position:Array.from(__testEngine.camera.transform.position),rotation:Array.from(__testEngine.camera.transform.rotation)})"
            default_pose=page.evaluate(pose_js)
            page.evaluate("""()=>{const original=window.fetch;window.__viewWrites=[];window.fetch=(u,o)=>{if(typeof o.body==='string'){const body=JSON.parse(o.body);if(body.op==='sceneSave')window.__viewWrites.push(body.data);}return original(u,o);};window.__restoreViewFetch=()=>window.fetch=original;}""")
            view=page.locator('#sceneCanvas');rect=view.bounding_box();x=rect['x']+rect['width']/2;y=rect['y']+rect['height']/2
            page.mouse.move(x,y);page.mouse.down(button='right');page.mouse.move(x+40,y+25,steps=5);page.keyboard.down('w');page.wait_for_timeout(180);page.keyboard.up('w')
            assert page.evaluate('window.__viewWrites.length')==0
            assert page.evaluate('__testEngine.unscaledSystems.size')==1
            page.mouse.up(button='right');page.wait_for_function('window.__viewWrites.length===1');page.locator('#savingIndicator').wait_for(state='hidden')
            assert page.evaluate('__testEngine.unscaledSystems.size')==0
            moved=page.evaluate(pose_js);assert moved['position']!=default_pose['position'] and moved['rotation']!=default_pose['rotation']
            assert json.loads(view_path.read_text())=={**original_scene,'editorViewport':moved}
            page.evaluate("()=>{const c=document.querySelector('#sceneCanvas');for(let i=0;i<20;i++)c.dispatchEvent(new WheelEvent('wheel',{deltaY:-10,cancelable:true}));}")
            page.wait_for_function('window.__viewWrites.length===2');page.locator('#savingIndicator').wait_for(state='hidden');zoomed=page.evaluate(pose_js)
            assert zoomed['position']!=moved['position'];assert page.evaluate('window.__viewWrites.every(d=>!Object.hasOwn(d,"document"))')
            assert json.loads(view_path.read_text())=={**original_scene,'editorViewport':zoomed}
            assert page.locator('#undo').is_disabled() and page.locator('#redo').is_disabled()
            page.evaluate('()=>{window.__restoreViewFetch();}');page=restart(page);page.wait_for_function("document.querySelector('#projectLabel').textContent==='Test' && !document.querySelector('main').inert")
            assert page.evaluate(pose_js)==zoomed
            page.locator('#resetView').click();page.wait_for_function('p=>JSON.stringify(Array.from(__testEngine.camera.transform.position))===JSON.stringify(p)',arg=default_pose['position']);page.wait_for_timeout(400);page.locator('#savingIndicator').wait_for(state='hidden');assert json.loads(view_path.read_text())['editorViewport']==default_pose
            print('Viewport persistence: fly and wheel burst, two metadata-only writes, no history, reopen and reset passed',flush=True)
            if os.environ.get('XE_VIEWPORT_ONLY')=='1':
                assert not errors,errors;browser.close();raise SystemExit(0)
            # Project parent / .xac metadata and context actions. Preserve original scene after temporary edits.
            assert (project/'Test.xac').is_file() and not (project/'project.json').exists()
            page.locator('[data-tree-tab=scenes]').click();page.locator('#sceneList [data-project-node]').click()
            page.locator('#inspector [data-project-setting=description]').wait_for();assert page.locator('#inspector button').count()==0
            manifest=project/'Test.xac';scene_bytes=(project/'scenes/Main.json').read_bytes()
            page.evaluate("""()=>{const fetch=window.fetch;window.fetch=async(url,options)=>{if(typeof options.body==='string'&&JSON.parse(options.body).op==='projectSettings'){await new Promise(r=>window.__releaseSettings=r);}return fetch(url,options);};window.__restoreSettings=()=>{window.fetch=fetch;};}""")
            desc=page.locator('#inspector [data-project-setting=description]');desc.fill('Project inspector regression');desc.press('Tab')
            page.locator('#savingIndicator').wait_for(state='visible');page.wait_for_function('typeof window.__releaseSettings==="function"')
            assert json.loads(manifest.read_text()).get('description','')!='Project inspector regression'
            page.evaluate('()=>{window.__restoreSettings();window.__releaseSettings();}');page.locator('#savingIndicator').wait_for(state='hidden')
            assert (project/'scenes/Main.json').read_bytes()==scene_bytes
            page.wait_for_function("document.querySelector('#status').textContent==='Propiedades del proyecto guardadas'")
            assert json.loads((project/'Test.xac').read_text())['description']=='Project inspector regression'
            page.evaluate("""()=>{const fetch=window.fetch;window.fetch=async(url,options)=>{if(typeof options.body==='string'&&JSON.parse(options.body).op==='projectSettings')return new Response(JSON.stringify({error:'Injected settings write failure'}),{status:400,headers:{'content-type':'application/json'}});return fetch(url,options);};window.__restoreSettings=()=>{window.fetch=fetch;};}""")
            desc.fill('Failed edit');desc.press('Tab');page.wait_for_function("document.querySelector('#status').textContent==='Injected settings write failure'");page.locator('#savingIndicator').wait_for(state='hidden')
            assert desc.input_value()=='Project inspector regression' and json.loads(manifest.read_text())['description']=='Project inspector regression'
            page.evaluate('()=>window.__restoreSettings()');desc.fill('Recovered edit');desc.press('Tab');page.locator('#savingIndicator').wait_for(state='hidden');assert json.loads(manifest.read_text())['description']=='Recovered edit'
            desc.fill('Project inspector regression');desc.press('Tab');page.locator('#savingIndicator').wait_for(state='hidden')
            assert page.locator('#sceneList .project-scenes [data-scene-node]').count()==1
            page.locator('[data-tree-tab=hierarchy]').click();scene_before=(project/'scenes/Main.json').read_bytes()
            page.locator('#tree .tree-label').filter(has_text='Floor').first.click(button='right')
            menu=page.locator('#actantContextMenu');assert menu.get_by_role('menuitem',name='Añadir componente',exact=True).count()==0 and menu.get_by_role('menuitem',name='Prefab',exact=True).count()==0;menu.get_by_role('menuitem',name='Nuevo actante',exact=True).hover();menu.get_by_role('menuitem',name='3D',exact=True).hover();assert menu.get_by_role('menuitem',name='Cubo',exact=True).is_visible()
            assert menu.locator('.hierarchy-menu-panel').count()==3
            # A visible menu leaf creates a real child and shares the same authoring action.
            menu.get_by_role('menuitem',name='Cubo',exact=True).click();page.locator('#savingIndicator').wait_for(state='hidden')
            child_id=page.locator('#tree .tree-row.selected').get_attribute('data-guid');assert page.evaluate("id=>__testEngine.world.guids.get(id).parent.name==='Floor'",child_id)
            branch_before=(project/'scenes/Main.json').read_bytes()
            floor=page.locator('#tree .tree-label').filter(has_text='Floor').first
            floor.click(button='right');page.locator('#contextCollapse').click()
            assert floor.locator('..').get_attribute('aria-expanded')=='false'
            assert page.locator(f'#tree .tree-row[data-guid="{child_id}"]').count()==0
            floor.click(button='right');page.locator('#contextExpand').click()
            assert floor.locator('..').get_attribute('aria-expanded')=='true'
            child=page.locator(f'#tree .tree-row[data-guid="{child_id}"] .tree-label');assert child.is_visible()
            child.click(button='right');assert page.locator('#contextCollapse').is_disabled() and page.locator('#contextExpand').is_disabled();page.keyboard.press('Escape')
            assert (project/'scenes/Main.json').read_bytes()==branch_before
            # View flags are inherited, transient and do not change authored activation.
            def viewport_command(target,id):
                target.click(button='right');menu.get_by_role('menuitem',name='Estado del viewport',exact=True).hover();menu.locator('#'+id).click()
            viewport_command(floor,'contextHide');assert floor.locator('..').get_attribute('data-view-hidden')=='' and child.locator('..').get_attribute('data-view-hidden')==''
            assert page.evaluate("id=>{const e=__testEngine,r=e.renderer,c=e.world.guids.get(id);return c.active&&!r.renderFilter(c)&&!r.gizmos.selected}",child_id)
            viewport_command(floor,'contextLock');assert child.locator('..').get_attribute('data-view-locked')==''
            assert page.evaluate("id=>!__testEngine.renderer.gizmos.pickFilter(__testEngine.world.guids.get(id))",child_id)
            assert (project/'scenes/Main.json').read_bytes()==branch_before
            page.locator('#gamePlay').click();page.locator('#gamePreviewFrame').wait_for()
            assert not page.evaluate('__testEngine.running');assert page.evaluate("id=>__testEngine.world.guids.get(id).active",child_id)
            page.locator('#gameStop').click();page.locator('#gamePreviewFrame').wait_for(state='detached');page.wait_for_function('__testEngine.running')
            assert page.evaluate("id=>{const r=__testEngine.renderer,c=__testEngine.world.guids.get(id);return !r.renderFilter(c)&&!r.gizmos.pickFilter(c)}",child_id)
            viewport_command(floor,'contextHide');assert child.locator('..').get_attribute('data-view-hidden') is None and child.locator('..').get_attribute('data-view-locked')==''
            viewport_command(floor,'contextClearView');assert child.locator('..').get_attribute('data-view-locked') is None
            assert page.evaluate("()=>!__testEngine.renderer.renderFilter&&!__testEngine.renderer.gizmos.pickFilter") and (project/'scenes/Main.json').read_bytes()==branch_before
            # A locked descendant protects ancestor transformations and deletion, without locking unrelated siblings.
            viewport_command(child,'contextLock');child.click()
            name=page.locator('#inspector [data-actant-name]');assert name.is_disabled()
            assert page.locator('#remove').is_disabled() and page.locator('#duplicate').is_disabled()
            assert page.evaluate('()=>!__testEngine.renderer.gizmos.selected')
            name.evaluate("el=>{el.value='Forbidden';el.dispatchEvent(new Event('change',{bubbles:true}));}")
            page.wait_for_function("document.querySelector('#status').textContent==='Edición bloqueada en la selección'")
            assert page.evaluate("id=>__testEngine.world.guids.get(id).name!='Forbidden'",child_id)
            floor.click();assert page.locator('#remove').is_disabled() and page.locator('#inspector [data-actant-name]').is_disabled()
            assert page.evaluate('()=>!__testEngine.renderer.gizmos.selected')
            sphere=page.locator('#tree .tree-label').filter(has_text='Sphere').first
            sphere.click(modifiers=['Control']);assert page.locator('#tree .tree-row.selected').count()==2
            assert page.locator('#inspector [aria-label="position"] input').first.is_disabled()
            sphere.click();assert page.locator('#inspector [data-actant-name]').is_enabled() and page.locator('#remove').is_enabled()
            sphere_id=sphere.locator('..').get_attribute('data-guid')
            original_parent=page.evaluate('id=>__testEngine.world.guids.get(id).parent.guid',sphere_id)
            page.evaluate("()=>document.querySelector('#status').textContent='Lock regression: pending drop'")
            sphere.locator('..').drag_to(child.locator('..'))
            page.wait_for_function("document.querySelector('#status').textContent==='Edición bloqueada en la selección'")
            assert page.evaluate('id=>__testEngine.world.guids.get(id).parent.guid',sphere_id)==original_parent
            viewport_command(child,'contextLock');child.click();assert page.locator('#inspector [data-actant-name]').is_enabled()
            assert (project/'scenes/Main.json').read_bytes()==branch_before
            print('Viewport flags DOM: inheritance, ancestor and mixed selection protection, blocked destination, Play/Stop isolation, unlock, disk unchanged',flush=True)
            page.locator('#filter').fill('Floor');floor.click(button='right');assert page.locator('#contextCollapse').is_disabled();page.keyboard.press('Escape');page.locator('#filter').fill('')
            child.click(button='right');page.locator('#contextRemove').click();page.locator('#savingIndicator').wait_for(state='hidden')
            assert (project/'scenes/Main.json').read_bytes()==scene_before
            print('Hierarchy branch: recursive commands, leaf and search protections, unchanged disk passed',flush=True)
            page.locator('#tree .tree-label').filter(has_text='Floor').first.click(button='right')
            page.keyboard.press('Escape');assert not menu.is_visible()
            # Keyboard navigation and edge positioning of the cascading menu.
            page.locator('#tree .tree-label').filter(has_text='Floor').first.evaluate("el=>el.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:innerWidth-2,clientY:innerHeight-2}))")
            menu.wait_for();page.keyboard.press('ArrowRight');page.keyboard.press('ArrowDown');page.keyboard.press('ArrowRight');assert menu.get_by_role('menuitem',name='Cubo',exact=True).is_visible()
            assert menu.locator('.hierarchy-menu-panel').evaluate_all('panels=>panels.every(p=>{const r=p.getBoundingClientRect();return r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight})')
            page.keyboard.press('Escape')
            page.locator('#tree .tree-label').filter(has_text='Floor').first.click(button='right');page.locator('#contextDuplicate').click()
            page.locator('#savingIndicator').wait_for(state='hidden');guid=page.locator('#tree .tree-row.selected').get_attribute('data-guid')
            tags=page.locator('#inspector label').filter(has_text='Tags').locator('input');tags.fill('enemy, patrol');tags.press('Tab')
            page.locator(f'#tree .tree-row[data-guid="{guid}"] .tree-label').click();panel=page.locator('#inspector section[data-section="Añadir componente"]');panel.locator('select').select_option('npc');panel.locator('button').click();page.locator('#savingIndicator').wait_for(state='hidden')
            saved=json.loads((project/'scenes/Main.json').read_text());assert saved['entities'][guid]['tags']==['enemy','patrol'] and saved['entities'][guid]['components']['npc']['enabled']
            page.locator('#filter').fill('patrol');page.wait_for_function("document.querySelectorAll('#tree .tree-row').length===2");page.locator('#filter').fill('')
            # Toolbar and context creation use the same menu leaves. Filter changes are UI only.
            page.locator('#primitiveMenu').click();menu.get_by_role('menuitem',name='3D',exact=True).hover();assert menu.locator('#create-box').is_visible();assert menu.locator('#contextRemove').count()==0;page.keyboard.press('Escape');page.locator('#primitiveMenu').click();assert menu.is_visible();page.locator('#primitiveMenu').click();assert not menu.is_visible()
            assert page.evaluate("()=>{const [a,b,c]=['primitiveMenu','filter','hierarchyFilter'].map(id=>document.getElementById(id).getBoundingClientRect());return a.right<=b.left+1&&b.right<=c.left+1&&Math.abs(a.top-c.top)<3}")
            before_filters=(project/'scenes/Main.json').read_bytes();tree=page.locator('#tree');tree_before=tree.bounding_box();scroll_before=tree.evaluate('el=>el.scrollTop')
            page.locator('#hierarchyFilter').click();opts=page.locator('#hierarchySearchOptions');assert opts.is_visible()
            assert tree.bounding_box()==tree_before and tree.evaluate('el=>el.scrollTop')==scroll_before
            overlay=opts.bounding_box();assert abs(overlay['y']-tree_before['y'])<1 and overlay['height']<=tree_before['height']+1
            assert page.evaluate("()=>[...document.querySelectorAll('input[type=checkbox]')].every(e=>getComputedStyle(e).appearance==='none'&&getComputedStyle(e,'::before').borderRadius==='50%')")
            # Check actual keyboard semantics and theme styling, not a simulated switch div.
            smart=opts.locator('#smartSearch');smart.focus();page.keyboard.press('Space');assert not smart.is_checked();page.keyboard.press('Space');assert smart.is_checked()
            assert page.evaluate("()=>{const e=document.querySelector('#smartSearch'),s=getComputedStyle(e,'::before');return s.right!=='auto'&&parseFloat(s.right)>0}")
            opts.locator('#searchSelectAll').focus();page.keyboard.press('Delete');assert (project/'scenes/Main.json').read_bytes()==before_filters;assert page.locator(f'#tree .tree-row[data-guid="{guid}"]').count()==1
            for field in ['name','tags','guid']:opts.locator(f'[data-search-field={field}]').uncheck()
            opts.locator('[data-search-field=component]').check();page.locator('#filter').fill('npc');page.wait_for_function("document.querySelectorAll('#tree .tree-row').length===2")
            page.locator('#filter').fill('patrol');assert page.locator('#tree .tree-row').count()==0
            opts.locator('[data-search-field=tags]').check();page.locator('#filter').fill('patrol npc');assert page.locator('#tree .tree-row').count()==2
            opts.locator('#smartSearch').uncheck();assert page.locator('#tree .tree-row').count()==0;opts.locator('#smartSearch').check();assert page.locator('#tree .tree-row').count()==2
            opts.locator('#searchSelectAll').click();assert opts.locator('[data-search-field]:checked').count()==5;opts.locator('#searchSelectAll').click();assert opts.locator('[data-search-field]:checked').count()==0
            for field in ['name','tags','guid']:opts.locator(f'[data-search-field={field}]').check()
            page.locator('#filter').fill('');page.keyboard.press('Escape');assert not opts.is_visible();assert tree.bounding_box()==tree_before;assert (project/'scenes/Main.json').read_bytes()==before_filters
            if os.environ.get('XE_HIERARCHY_SCREENSHOT'):
                page.locator('#hierarchyFilter').click();page.locator('#panelactant').screenshot(path=os.environ['XE_HIERARCHY_SCREENSHOT']);page.locator('#hierarchyFilter').click()
            print('Hierarchy search: shared creation, component/tag filters, smart words, select all, same row and unchanged disk passed',flush=True)

            page.locator(f'#tree .tree-row[data-guid="{guid}"] .tree-label').click(button='right');page.locator('#contextDuplicate').click();page.locator('#savingIndicator').wait_for(state='hidden')
            duplicate=page.locator('#tree .tree-row.selected').get_attribute('data-guid');assert duplicate!=guid
            assert page.evaluate("id=>__testEngine.world.guids.get(id).tags.has(['enemy','patrol'])",duplicate)
            page.locator(f'#tree .tree-row[data-guid="{guid}"] .tree-label').click(button='right');page.locator('#contextCopy').click()
            page.locator(f'#tree .tree-row[data-guid="{duplicate}"] .tree-label').click(button='right');page.locator('#contextPaste').click();page.locator('#savingIndicator').wait_for(state='hidden')
            pasted=page.locator('#tree .tree-row.selected').get_attribute('data-guid');assert pasted not in [duplicate,guid]
            assert page.evaluate("ids=>{const a=__testEngine.world.guids.get(ids[0]),b=__testEngine.world.guids.get(ids[1]);return b.parent.guid===ids[2]&&a.getComponent('render').mesh===b.getComponent('render').mesh&&b.tags.has('patrol')}",[guid,pasted,duplicate])
            for key in [duplicate,guid]:
                page.locator(f'#tree .tree-row[data-guid="{key}"] .tree-label').click(button='right');page.locator('#contextRemove').click();page.locator('#savingIndicator').wait_for(state='hidden')
            assert (project/'scenes/Main.json').read_bytes()==scene_before
            print('Project/actant DOM: .xac, project autosave and disk indicator, cascading menus, keyboard/edge layout, component add, copy/paste/duplicate/delete, NPC/tags passed',flush=True)

            # Selection is UI-only; mixed local axes edit individually, group/duplicate/delete use one history entry each.
            root_id=page.locator('#tree .tree-row').first.get_attribute('data-guid')
            root_row=page.locator(f'#tree .tree-row[data-guid="{root_id}"] .tree-label')
            initial=(project/'scenes/Main.json').read_bytes()
            ids=[]
            for _ in range(2):
                root_row.click(button='right');menu.get_by_role('menuitem',name='Nuevo actante',exact=True).hover();menu.get_by_role('menuitem',name='Grupo vacío',exact=True).click();page.locator('#savingIndicator').wait_for(state='hidden');ids.append(page.locator('#tree .tree-row.selected').get_attribute('data-guid'))
            def row(id):return page.locator(f'#tree .tree-row[data-guid="{id}"] .tree-label')
            row(ids[0]).click();pos=page.locator('#inspector [aria-label="position"] input');pos.nth(0).fill('2');pos.nth(0).press('Tab');page.locator('#savingIndicator').wait_for(state='hidden')
            before_multi=(project/'scenes/Main.json').read_bytes()
            row(ids[1]).click(modifiers=['Control']);assert page.locator('#tree .tree-row.selected').count()==2
            assert pos.nth(0).input_value()=='' and page.locator('[data-mode="translate"]').is_enabled()
            assert (project/'scenes/Main.json').read_bytes()==before_multi
            # Common components use the same controls and one history transaction.
            add_common=page.locator('#inspector section[data-section="Añadir componente"]')

            add_common.locator('select').select_option('audioSource');add_common.locator('button').click();page.locator('#savingIndicator').wait_for(state='hidden')
            def common_audio():return page.locator('#inspector details[data-section="audioSource"]')
            def audio_values():return [json.loads((project/'scenes/Main.json').read_text())['entities'][id]['components'].get('audioSource') for id in ids]
            assert all(c and c['volume']==1 for c in audio_values())
            row(ids[0]).click();volume=common_audio().locator('label').filter(has_text='volume').locator('input');volume.fill('0.25');volume.press('Tab');page.locator('#savingIndicator').wait_for(state='hidden')
            common_audio().locator('label').filter(has_text='loop').locator('input').check();page.locator('#savingIndicator').wait_for(state='hidden')
            before_copy=(project/'scenes/Main.json').read_bytes()
            common_audio().locator('[data-copy-component="audioSource"]').click()
            page.locator('#inspector [data-paste-component="audioSource"]').wait_for()
            assert (project/'scenes/Main.json').read_bytes()==before_copy
            row(ids[1]).click(modifiers=['Control']);assert volume.input_value()==''
            loop=common_audio().locator('label').filter(has_text='loop').locator('input');assert loop.evaluate('el=>el.indeterminate')
            before_common=(project/'scenes/Main.json').read_bytes()
            volume.fill('0.5');volume.press('Tab');page.locator('#savingIndicator').wait_for(state='hidden')
            assert [c['volume'] for c in audio_values()]==[.5,.5]
            page.keyboard.press('Control+z');page.locator('#savingIndicator').wait_for(state='hidden');assert (project/'scenes/Main.json').read_bytes()==before_common
            assert page.locator('#tree .tree-row.selected').count()==2
            common_audio().locator('summary button[data-icon=trash]').click();page.locator('#savingIndicator').wait_for(state='hidden')
            assert audio_values()==[None,None] and (project/'scenes/Main.json').read_bytes()==before_multi
            print('Common component DOM: add, mixed scalar/boolean, one Undo, remove, byte-identical scene passed',flush=True)
            # Clipboard survives removal and Undo without retaining live component instances.
            page.locator('#inspector [data-paste-component="audioSource"]').click();page.locator('#savingIndicator').wait_for(state='hidden')
            assert all(c and c['volume']==.25 and c['loop'] for c in audio_values())
            page.keyboard.press('Control+z');page.locator('#savingIndicator').wait_for(state='hidden');assert (project/'scenes/Main.json').read_bytes()==before_multi
            row(ids[0]).click();page.locator('#inspector [data-paste-component="audioSource"]').click();page.locator('#savingIndicator').wait_for(state='hidden')
            volume.fill('0.75');volume.press('Tab');page.locator('#savingIndicator').wait_for(state='hidden');assert audio_values()[0]['volume']==.75 and audio_values()[1] is None
            row(ids[1]).click(modifiers=['Control']);before_paste=(project/'scenes/Main.json').read_bytes()
            page.locator('#inspector [data-paste-component="audioSource"]').click();page.locator('#savingIndicator').wait_for(state='hidden');assert all(c['volume']==.25 for c in audio_values())
            page.keyboard.press('Control+z');page.locator('#savingIndicator').wait_for(state='hidden');assert (project/'scenes/Main.json').read_bytes()==before_paste
            page.keyboard.press('Control+z');page.locator('#savingIndicator').wait_for(state='hidden')
            page.keyboard.press('Control+z');page.locator('#savingIndicator').wait_for(state='hidden');assert (project/'scenes/Main.json').read_bytes()==before_multi
            row(ids[0]).click();row(ids[1]).click(modifiers=['Control']);assert page.locator('#tree .tree-row.selected').count()==2
            print('Component clipboard DOM: copy no write, add and merge on mixed targets, Undo and selection passed',flush=True)
            page.wait_for_function('()=>__testEngine.renderer.gizmos.selectionGroup.length===2&&__testEngine.renderer.gizmos.handles.length>0')
            pos.nth(1).fill('3');pos.nth(1).press('Tab');page.locator('#savingIndicator').wait_for(state='hidden')
            assert page.evaluate('ids=>ids.every(id=>__testEngine.world.guids.get(id).transform.position[1]===3)&&__testEngine.world.guids.get(ids[0]).transform.position[0]===2',ids)
            # Drag all selected roots using genuine pointer events, then undo the single gesture.
            authored=(project/'scenes/Main.json').read_bytes()
            page.locator('#frame').click();page.locator('#savingIndicator').wait_for(state='hidden');page.wait_for_timeout(350)
            authored=(project/'scenes/Main.json').read_bytes()
            for mode in ['translate','rotate','scale']:
                page.locator(f'[data-mode="{mode}"]').click()
                page.wait_for_function("mode=>__testEngine.renderer.gizmos.handles.some(h=>h.mode===mode)",arg=mode)
                point=page.evaluate("""mode=>{const g=__testEngine.renderer.gizmos,r=g.renderer.canvas.getBoundingClientRect();for(const h of g.handles){if(h.mode!==mode||mode==='scale'&&!h.uniform||mode==='translate'&&(h.axisIndex!==0||h.points)||mode==='rotate'&&h.axisIndex!==1)continue;const p=h.points?h.points.reduce((a,b)=>[a[0]+b[0]/h.points.length,a[1]+b[1]/h.points.length],[0,0]):[(h.a[0]+h.b[0])/2,(h.a[1]+h.b[1])/2];if(g.hit(...p)!==h)continue;return [p[0]+r.left,p[1]+r.top,mode==='scale'?50:(h.b[0]-h.a[0])*(mode==='rotate'?4:.5),mode==='scale'?0:(h.b[1]-h.a[1])*(mode==='rotate'?4:.5)];}return null;}""",mode)
                assert point is not None,mode
                initial_trs=page.evaluate('ids=>ids.map(id=>Array.from(__testEngine.world.guids.get(id).transform.update()))',ids)
                x,y,dx,dy=point;page.mouse.move(x,y);page.mouse.down();page.wait_for_function('()=>!!__testEngine.renderer.gizmos.drag');page.mouse.move(x+dx,y+dy,steps=4);page.mouse.up();page.locator('#savingIndicator').wait_for(state='hidden')
                assert page.evaluate('([ids,initial])=>ids.every((id,i)=>Array.from(__testEngine.world.guids.get(id).transform.update()).some((v,j)=>Math.abs(v-initial[i][j])>1e-4))',[ids,initial_trs]),mode
                assert page.locator('#tree .tree-row.selected').count()==2 and (project/'scenes/Main.json').read_bytes()!=authored
                page.keyboard.press('Control+z');page.locator('#savingIndicator').wait_for(state='hidden');assert (project/'scenes/Main.json').read_bytes()==authored
                assert page.locator('#tree .tree-row.selected').count()==2
            # Restore the camera metadata changed by Frame, preserving the original byte check below.
            page.locator('#resetView').click();page.wait_for_timeout(400);page.locator('#savingIndicator').wait_for(state='hidden');assert json.loads((project/'scenes/Main.json').read_text())['editorViewport']==json.loads(initial)['editorViewport']
            page.locator('#pivot').click();assert page.locator('#pivot').get_attribute('aria-pressed')=='true';page.locator('#pivot').click()
            page.locator('#space').click();assert page.locator('#space').get_attribute('aria-pressed')=='true';page.locator('#space').click()
            print('Multi-gizmo DOM: real pointer move/rotate/scale and single undo for each',flush=True)
            row(ids[0]).click();row(ids[1]).click(modifiers=['Shift']);assert page.locator('#tree .tree-row.selected').count()==2
            # Selected rows are moved together with local TRS preserved; one Undo restores both.
            before_drag=(project/'scenes/Main.json').read_bytes()
            floor_row=page.locator('#tree .tree-row').filter(has_text='Floor').first
            source=page.locator(f'#tree .tree-row[data-guid="{ids[0]}"]');target_id=floor_row.get_attribute('data-guid')
            source.drag_to(floor_row);page.locator('#savingIndicator').wait_for(state='hidden')
            assert page.evaluate('([ids,target])=>ids.every(id=>__testEngine.world.guids.get(id).parent.guid===target&&__testEngine.world.guids.get(id).transform.position[1]===3)',[ids,target_id])
            assert page.locator('#tree .tree-row.selected').count()==2
            page.keyboard.press('Control+z');page.locator('#savingIndicator').wait_for(state='hidden');assert (project/'scenes/Main.json').read_bytes()==before_drag
            row(ids[0]).click(button='right');page.locator('#contextGroup').click();page.locator('#savingIndicator').wait_for(state='hidden')
            group_id=page.locator('#tree .tree-row.selected').get_attribute('data-guid')
            assert page.evaluate('([ids,g])=>ids.every(id=>__testEngine.world.guids.get(id).parent.guid===g&&__testEngine.world.guids.get(id).transform.position[1]===3)&&__testEngine.world.guids.get(g).transform.position.every(v=>v===0)',[ids,group_id])
            page.keyboard.press('Control+z');page.locator('#savingIndicator').wait_for(state='hidden');assert page.locator('#tree .tree-row.selected').count()==2
            assert page.evaluate("ids=>ids.every(id=>__testEngine.world.guids.get(id).parent.name==='Main')",ids)
            row(ids[1]).click(button='right');page.locator('#contextDuplicate').click();page.locator('#savingIndicator').wait_for(state='hidden');assert page.locator('#tree .tree-row.selected').count()==2
            copies=page.locator('#tree .tree-row.selected').evaluate_all('rows=>rows.map(row=>row.dataset.guid)');assert not set(ids)&set(copies)
            row(copies[0]).click(button='right');page.locator('#contextRemove').click();page.locator('#savingIndicator').wait_for(state='hidden');assert page.evaluate('ids=>ids.every(id=>!__testEngine.world.guids.has(id))',copies)
            row(ids[0]).click();row(ids[1]).click(modifiers=['Control']);row(ids[0]).click(button='right');page.locator('#contextRemove').click();page.locator('#savingIndicator').wait_for(state='hidden')
            assert (project/'scenes/Main.json').read_bytes()==initial
            print('Multi-selection DOM: ctrl/range, mixed local axes, shared transaction, grouping, undo, duplicate and delete passed',flush=True)
            # On-demand renderer geometry sampling. Only the GPU result is simulated.
            page.evaluate("""()=>{const r=__testEngine.renderer;window.__profileReads=0;r.measureGeometry=async()=>{__profileReads++;return {registeredInstances:17,visibleInstances:12,submittedTriangles:1234,frustumRejected:5,occlusionRejected:null,lodInstances:[9,3,0,0],impostorInstances:0};};}""")
            page.locator('#menubar summary').nth(2).click();page.locator('#profiler').click();dialog=page.locator('#profilerDialog');dialog.wait_for()
            assert page.evaluate('__profileReads')==1 and '1234' in dialog.inner_text() and '9 / 3 / 0 / 0' in dialog.inner_text() and 'GPU contabilizada' in dialog.inner_text()
            assert dialog.locator('dt').filter(has_text='Oclusión rechazados').evaluate("el=>el.nextElementSibling.textContent")=='—'
            assert dialog.locator('#frameQueueLimit, #compareFrameQueue').count()==0
            assert not dialog.evaluate("el=>el.matches(':modal')") and page.evaluate('__testEngine.framePipelineReport().limit')==4
            dialog.get_by_role('button',name='Cerrar').click();page.wait_for_timeout(50);assert page.evaluate('__profileReads')==1
            # Reuse the real bounded recorder, injecting deterministic stage timings in the test-only mock.
            page.locator('#menubar summary').nth(2).click();page.locator('#profiler').click();dialog.wait_for();dialog.locator('#cpuProfileCapture').click();dialog.wait_for(state='hidden')
            assert page.evaluate('()=>__testEngine.renderer.cpuProfiler.enabled')
            page.evaluate("""()=>{const p=__testEngine.renderer.cpuProfiler;p.gameMark("physics",0,1.25);p.gameMark("animation",0,.75);p.begin(1,0);for(let i=1;i<=9;i++)p.mark(i);p.record(1,16,2,{cpuSubmitMs:9},1,{},60);}""")
            page.locator('#menubar summary').nth(2).click();page.locator('#profiler').click();dialog.wait_for();assert '9.000 / 9.000 / 9.000 / 9.000' in dialog.inner_text()
            dialog.locator('#cpuProfileCapture').click();assert page.evaluate('()=>!__testEngine.renderer.cpuProfiler.enabled&&__testEngine.renderer.cpuProfiler.rows===null')
            assert '9.000 / 9.000 / 9.000 / 9.000' in dialog.inner_text();assert '1.250 / 1.250 / 1.250 / 1.250' in dialog.inner_text();dialog.get_by_role('button',name='Cerrar').click()
            page.evaluate('()=>{delete __testEngine.renderer.measureGeometry;}');assert (project/'scenes/Main.json').read_bytes()==initial
            print('On-demand profiler DOM: one geometry sample, unavailable values explicit, no scene write',flush=True)

            def check_prefab_update():
                scene_path=project/'scenes'/page.evaluate("localStorage.getItem('xeProjectScene')")
                page.locator('#primitiveMenu').click();page.locator('#actantContextMenu').get_by_role('menuitem',name='3D',exact=True).hover();page.locator('#create-box').click();page.locator('#savingIndicator').wait_for(state='hidden')
                source=page.locator('#tree .tree-row.selected').get_attribute('data-guid')
                page.evaluate("window.prompt=()=> 'Editable prefab'");page.locator('#menubar summary').nth(1).click();page.locator('#savePrefab').click()
                asset=page.locator('#assets .asset-item').filter(has_text='Editable prefab.prefab.json');asset.wait_for()
                path=project/'assets/Editable prefab.prefab.json';old=path.read_bytes()
                asset_id=next(k for k,v in json.loads((project/'Test.xac').read_text())['assets'].items() if v==path.name)
                asset.click();page.locator('#inspector button').filter(has_text='Añadir a escena').click();page.locator('#savingIndicator').wait_for(state='hidden')
                copy=page.locator('#tree .tree-row.selected').get_attribute('data-guid');assert copy!=source
                page.locator(f'#tree .tree-row[data-guid="{source}"] .tree-label').click()
                name=page.locator('#inspector [data-section=Actante] input[type=text]').first;name.fill('Updated template');name.press('Tab');page.locator('#savingIndicator').wait_for(state='hidden')
                before=scene_path.read_bytes();registry=(project/'Test.xac').read_bytes()
                page.locator('#menubar summary').nth(1).click();page.locator('#updatePrefab').click();page.locator('#materialDialog').wait_for(state='visible')
                page.locator('#materialFilter').fill(path.name);page.locator(f'#materialChoices button[data-id="{asset_id}"]').click()
                page.evaluate('window.confirm=()=>false');page.locator('#applyMaterial').click();assert path.read_bytes()==old and page.locator('#materialDialog').is_visible()
                page.evaluate('window.confirm=()=>true');page.locator('#applyMaterial').click();page.locator('#materialDialog').wait_for(state='hidden')
                assert json.loads(path.read_text())['nodes'][0]['name']=='Updated template';assert scene_path.read_bytes()==before and (project/'Test.xac').read_bytes()==registry
                assert page.evaluate("id=>__testEngine.world.guids.get(id).name!=='Updated template'",copy)
                asset.click();page.locator('#inspector button').filter(has_text='Añadir a escena').click();page.locator('#savingIndicator').wait_for(state='hidden')
                new=page.locator('#tree .tree-row.selected').get_attribute('data-guid');assert new not in (source,copy)
                saved=json.loads(scene_path.read_text());assert saved['entities'][new]['name']=='Updated template' and saved['entities'][copy]['name']!='Updated template'
                assert not errors,errors
                print('Prefab update DOM: virtual catalogue, cancellation, atomic replacement by ID, unchanged scene/registry, old copy independent, new copy uses update',flush=True)
            if os.environ.get('XE_PREFAB_UPDATE_ONLY')=='1':
                check_prefab_update();browser.close();raise SystemExit(0)
            assert page.locator('.viewport-hint').count()==0 and page.locator('[name=hints]').count()==0
            assert page.locator('#projectLabel').evaluate("el=>el.previousElementSibling.id==='menubar'")
            assert page.locator('#viewStats dt').count()==7 and page.locator('#viewStats dd').count()==7
            font_sizes=[]
            for width,height in [(1280,720),(1920,1080),(3840,2160)]:
                page.set_viewport_size({'width':width,'height':height})
                data=page.evaluate("""()=>{const panel=document.querySelector('#viewStats'),rect=panel.getBoundingClientRect();return {font:parseFloat(getComputedStyle(document.documentElement).fontSize),compact:rect.height<rect.width,inlineClose:Math.abs(document.querySelector('#closeStats').getBoundingClientRect().y+document.querySelector('#closeStats').getBoundingClientRect().height/2-document.querySelector('#statFPS').getBoundingClientRect().y-document.querySelector('#statFPS').getBoundingClientRect().height/2)<1,clipped:panel.scrollHeight>panel.clientHeight+1||panel.scrollWidth>panel.clientWidth+1}}""")
                assert data['compact'] and data['inlineClose'] and not data['clipped'],data
                font_sizes.append(data['font'])
            assert all(abs(a-b)<.02 for a,b in zip(font_sizes,[13.2,19.008,26.4])),font_sizes
            assert page.locator('header').evaluate("el=>getComputedStyle(el).textShadow!=='none'&&getComputedStyle(el).boxShadow!=='none'")
            # Maximize hides header/footer and fits the entire browser content area.
            expanded=[]
            for width,height in [(1440,900),(800,600),(390,844),(600,400)]:
                page.set_viewport_size({'width':width,'height':height})
                page.locator('#expandView').click()
                data=page.evaluate("""()=>{const r=s=>document.querySelector(s).getBoundingClientRect(),h=r('header'),f=r('footer'),m=r('main'),v=r('#panelvieport');return {headerHidden:h.height===0,footerHidden:f.height===0,top:v.top,bottom:v.bottom,screen:innerHeight,main:m.height,sideHidden:document.querySelector('#panelactant').getClientRects().length===0,assetsHidden:document.querySelector('#assetPanel').getClientRects().length===0}}""")
                assert data['sideHidden'] and data['assetsHidden'] and data['headerHidden'] and data['footerHidden'] and abs(data['top'])<1 and abs(data['bottom']-data['screen'])<1 and data['main']>0,data
                expanded.append(data)
                page.locator('#expandView').click();assert page.locator('#panelactant').is_visible() and page.locator('#assetPanel').is_visible() and page.locator('header').is_visible() and page.locator('footer').is_visible()
                page.evaluate('window.scrollTo(0,0)')
            page.set_viewport_size({'width':1440,'height':900})
            # Known frame interval in mock engine, not a GPU performance measurement.
            page.evaluate('__testEngine.frameTimeMs=20')
            page.wait_for_function("document.querySelector('#statFrame').textContent==='20.00 ms'&&document.querySelector('#statFPS').textContent==='50'")
            assert page.locator('#statDispatches').count()==0 and page.locator('#gizmoStats').count()==0
            hud=page.locator('#viewStats');page.mouse.move(2,2)
            page.wait_for_function("Number(getComputedStyle(document.querySelector('#viewStats')).opacity)===.45")
            hud.hover();page.wait_for_function("Number(getComputedStyle(document.querySelector('#viewStats')).opacity)===1")
            before_stats=(project/'scenes/Main.json').read_bytes()
            assert page.evaluate('__testEngine.renderer.profiler.interval')==0
            # Exercise opt-in with a simulated supported capability; no physical GPU time inferred.
            page.evaluate('__testEngine.renderer.profiler.supported=true')
            page.locator('#closeStats').click();hud.wait_for(state='hidden')
            assert page.evaluate("JSON.parse(localStorage.getItem('xePreferences')).stats===false&&document.querySelector('#toggleStats').getAttribute('aria-pressed')==='false'&&!document.querySelector('[name=stats]').checked")
            page.locator('#menubar summary').nth(2).click();page.locator('#toggleStats').click();hud.wait_for(state='visible')
            assert page.evaluate("JSON.parse(localStorage.getItem('xePreferences')).stats===true&&document.querySelector('#toggleStats').getAttribute('aria-pressed')==='true'&&document.querySelector('[name=stats]').checked")
            assert page.evaluate('__testEngine.renderer.profiler.interval')==600
            page.evaluate('Object.assign(__testEngine.renderer.stats,{gpuTiming:{timestamp:performance.now()},gpuMs:2.5})')
            page.wait_for_function("document.querySelector('#statGPU').textContent==='2.50 ms'")
            page.locator('#closeStats').click();hud.wait_for(state='hidden');assert page.evaluate('__testEngine.renderer.profiler.interval')==0
            page.locator('#menubar summary').nth(2).click();page.locator('#toggleStats').click();hud.wait_for(state='visible')
            assert (project/'scenes/Main.json').read_bytes()==before_stats
            glow=page.evaluate("""()=>{const root=document.documentElement,old=root.dataset.theme;try{return ['ice','matrix','graphite'].map(theme=>{root.dataset.theme=theme;return {theme,text:getComputedStyle(document.body).textShadow,line:getComputedStyle(document.querySelector('.panel'),'::after').boxShadow,header:getComputedStyle(document.querySelector('header')).boxShadow}})}finally{root.dataset.theme=old}}""")
            assert all('3px' in g['text'] and '9px' in g['text'] and '0.58' in g['text'] and 'inset' in g['line'] and '8px' in g['line'] for g in glow),glow
            print('Viewport HUD JSON '+json.dumps({'expanded':expanded,'frameMs':20,'fps':50,'opacity':[.45,1],'preferences':True,'sceneUnchanged':True,'glow':glow}),flush=True)
            assert page.locator('#inspector label > span').first.evaluate("el=>getComputedStyle(el).cursor==='default'&&getComputedStyle(el).textAlign==='left'&&getComputedStyle(el.parentElement).alignItems==='start'")
            print('Responsive editor UI JSON '+json.dumps({'fontPx':font_sizes,'resolutions':['1280x720','1920x1080','3840x2160'],'compactStats':True,'noHint':True,'projectAfterMenu':True,'labels':True}),flush=True)

            assert page.locator('#assetSearch').evaluate("el=>el.parentElement.classList.contains('panel-head')")
            assert page.locator('#actantCount').evaluate("el=>el.parentElement.dataset.treeTab==='hierarchy'")
            assert page.locator('#assetUp').count()==0
            count=page.locator('#actantCount').inner_text();page.locator('#tree .tree-toggle').first.click();assert page.locator('#actantCount').inner_text()==count;assert page.locator('#tree .tree-row').count()==1
            page.locator('#filter').fill('xyz-not-found');assert page.locator('#actantCount').inner_text()==count;page.locator('#filter').fill('');page.locator('#tree .tree-toggle').first.click()
            assert page.locator('#inspector').inner_text().find('Actante')>=0;check_inspector('Actant root')
            assert page.evaluate("()=>!document.querySelector('#assetPanel').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}))");assert page.locator('#assetDialog').is_visible();page.locator('#assetCancel').click()
            assert page.locator('#menubar #audit').get_attribute('data-icon')=='bug';assert page.locator('footer #audit').count()==0
            assert page.locator('#selectionId').count()==0;assert page.locator('header #engineVersion').count()==0;assert page.locator('header .brand-logo span').count()==2;assert page.locator('link[rel=icon]').get_attribute('href')=='xactoraengine.webp';assert page.locator('.brand-symbol').evaluate('el=>getComputedStyle(el).backgroundImage')==page.locator('.brand-wordmark').evaluate('el=>getComputedStyle(el).backgroundImage');assert page.locator('.brand-symbol').evaluate('el=>getComputedStyle(el).backgroundPosition')!=page.locator('.brand-wordmark').evaluate('el=>getComputedStyle(el).backgroundPosition');assert page.locator('#importAssets').get_attribute('data-icon')=='asset-import'
            # The combined audit calls real Web Audio/Input; the GPU audit itself cannot pass on the simulated device.
            reports=[];page.on('console',lambda msg:reports.append(json.loads(msg.text.removeprefix('Editor native audit JSON '))) if msg.text.startswith('Editor native audit JSON ') else None)
            assert page.locator('#menubar a').count()==0;page.locator('#menubar summary').last.click();page.locator('#audit').click();page.wait_for_function("/Auditoría de editor (aprobada|fallida)/.test(document.querySelector('#status').textContent)",timeout=20000);assert page.locator('#auditDialog').count()==0;assert reports and reports[-1]['audio']['passed'] and reports[-1]['input']['passed'] and reports[-1]['unifiedUpdate']['passed'] and reports[-1]['memoryBefore']['heap'] is None and 'memoryReport' in reports[-1],reports
            page.locator('#menubar summary').last.click();page.locator('#help').click();assert page.locator('#helpDialog').is_visible();assert page.locator('#engineVersion').inner_text()==json.loads((root/'package.json').read_text())['version'];page.locator('#helpDialog form button').click()
            page.locator('#tree .tree-label').filter(has_text='Cursor').click();assert page.locator('#inspector input').first.is_disabled();assert page.locator('[data-mode=rotate]').is_disabled();assert not page.locator('#tree .tree-row').filter(has_text='Cursor').get_attribute('draggable')=='true'
            cursor_toggle=page.locator('#inspector label').filter(has_text='Mostrar cursor en viewport').locator('input')
            assert cursor_toggle.is_checked();before_cursor=(project/'scenes/Main.json').read_bytes()
            cursor_toggle.uncheck();page.wait_for_function("!__testEngine.renderer.gizmos.cursorVisible&&!__testEngine.renderer.gizmos.handles.length&&!__testEngine.renderer.gizmos.targets.some(t=>t.actant===__testEngine.renderer.gizmos.cursor)")
            assert page.evaluate("JSON.parse(localStorage.getItem('xePreferences')).cursorVisible===false");assert (project/'scenes/Main.json').read_bytes()==before_cursor
            cursor_toggle.check();page.wait_for_function("__testEngine.renderer.gizmos.cursorVisible");assert (project/'scenes/Main.json').read_bytes()==before_cursor
            cursor_toggle.uncheck();page.wait_for_function("!__testEngine.renderer.gizmos.cursorVisible")
            print('Cursor visibility: preference only, no icon/handles/picking when hidden, unchanged scene',flush=True)
            # Delay the first save in the transport: subsequent edits must queue, not disappear.
            page.evaluate("""()=>{const original=window.fetch;window.__saveCalls=[];window.fetch=async(u,o)=>{if(typeof o.body==='string'){const {op,data}=JSON.parse(o.body);if(op==='sceneSave'){window.__saveCalls.push(data.document);if(window.__saveCalls.length===1)await new Promise(r=>window.__releaseSave=r);}}return original(u,o);};window.__restoreSave=()=>window.fetch=original;}""")
            x=page.locator('#inspector input[type=number]').first;x.fill('2');x.press('Tab');page.wait_for_function("document.querySelector('#inspector input[type=number]').value==='2'&&typeof window.__releaseSave==='function'")
            page.locator('#savingIndicator').wait_for(state='visible')
            page.locator('#primitiveMenu').click();page.locator('#actantContextMenu').get_by_role('menuitem',name='3D',exact=True).hover();page.locator('#create-box').click();assert page.locator('#inspector input[type=number]').first.input_value()=='2'
            assert page.evaluate('window.__saveCalls.length')==1;assert page.locator('#savingIndicator').is_visible()
            page.evaluate('()=>window.__releaseSave()');page.locator('#savingIndicator').wait_for(state='hidden');assert page.evaluate('window.__saveCalls.length')==2
            page.evaluate('()=>window.__restoreSave()');saved=json.loads((project/'scenes/Main.json').read_text());assert saved['editorCursor']==[2,0,0] and saved['assets']==[];assert any(e['name']=='Cube' and e['position']==[2,0,0] for e in saved['entities'].values())
            guid=page.locator('#tree .tree-row.selected').get_attribute('data-guid');assert saved['entities'][guid]['resource_id']==guid and page.evaluate('(id)=>__testEngine.world.guids.has(id)',guid)
            assert page.locator('#inspector').inner_text().find(guid)>=0
            print('Autosave DOM: two ordered commits, disk scene and save indicator passed; GUID matches real actant and scene',flush=True)
            # Incremental TRS: two axes in the same form, live vectors and stable DOM.
            page.evaluate("()=>{window.__trsInput=document.querySelector('#inspector input[type=number]');window.__trsTree=document.querySelector('#tree .tree-row');window.__trsScene=document.querySelector('#sceneList [data-scene-node]');}")
            pos=page.locator('#inspector [role=group][aria-label="position"] input');pos.nth(1).fill('3');pos.nth(1).press('Tab');page.locator('#savingIndicator').wait_for(state='hidden');pos.nth(2).fill('4');pos.nth(2).press('Tab');page.locator('#savingIndicator').wait_for(state='hidden')
            assert page.evaluate("id=>Array.from(__testEngine.world.guids.get(id).transform.position).join(',')==='2,3,4' && __trsInput===document.querySelector('#inspector input[type=number]') && __trsTree===document.querySelector('#tree .tree-row') && __trsScene===document.querySelector('#sceneList [data-scene-node]')",guid)
            for axis in [1,2]:pos.nth(axis).fill('0');pos.nth(axis).press('Tab');page.locator('#savingIndicator').wait_for(state='hidden')
            assert json.loads((project/'scenes/Main.json').read_text())['entities'][guid]['position']==[2,0,0]
            print('Incremental TRS: live vector, stable inspector/tree/scenes and disk passed',flush=True)
            # Play stages an isolated package. Child execution is covered by the real Worker tests.
            scene_path=project/'scenes/Main.json';authored=scene_path.read_bytes()
            camera_guid=next(k for k,v in saved['entities'].items() if 'camera' in v['components'])
            assert page.locator('#gameStep').is_disabled()
            page.locator('.workspaces [data-layer=settings]').click();page.locator('#settingsGroups button').get_by_text('Viewport',exact=True).click();page.locator('[name=gameResolution]').select_option('640x360');page.locator('.workspaces [data-layer=viewport]').click()
            page.locator('[data-tree-tab=scenes]').click();page.locator('#sceneList [data-project-node]').click();page.locator('[data-project-setting=resolution]').select_option('360x640');page.locator('#savingIndicator').wait_for(state='hidden');page.locator('[data-tree-tab=hierarchy]').click()
            def preview_state(state):
                page.evaluate("state=>{const f=document.querySelector('#gamePreviewFrame');dispatchEvent(new MessageEvent('message',{origin:new URL(f.src).origin,source:f.contentWindow,data:{type:'xe-preview-state',state}}));}",state)
            page.locator('#gamePlay').click();frame=page.locator('#gamePreviewFrame');frame.wait_for()
            from urllib.parse import urljoin
            with urllib.request.urlopen(urljoin(frame.get_attribute('src'),'game.json'),timeout=10) as response: manifest=json.load(response)
            assert manifest['settings']['resolution']==[360,640] and manifest['version']==2 and 'execution' not in manifest['settings']
            assert not page.evaluate('__testEngine.running');assert page.locator('#inspector').evaluate("el=>el.closest('#panelatributes').inert")
            preview_state('playing');assert not page.locator('#gamePause').is_disabled();page.locator('#gamePause').click();preview_state('paused');assert not page.locator('#gameStep').is_disabled()
            page.locator('#gameStep').click();preview_state('paused');page.locator('#gameResume').click();preview_state('playing')
            page.locator('#gameStop').click();frame.wait_for(state='detached');page.wait_for_function('__testEngine.running')
            assert scene_path.read_bytes()==authored;assert not page.locator('#inspector').evaluate("el=>el.closest('#panelatributes').inert")
            assert not page.locator('#undo').is_disabled();assert page.locator('#gameStop').is_disabled();assert page.locator('#gameStep').is_disabled()
            assert page.evaluate("id=>__testEngine.world.guids.get(id).name==='Cube'&&__testEngine.world.guids.get(id).transform.position[0]===2",guid)
            page.locator('.workspaces [data-layer=settings]').click();page.locator('#settingsGroups button').get_by_text('Viewport',exact=True).click();page.locator('[name=gameResolution]').select_option('auto');page.locator('.workspaces [data-layer=viewport]').click()
            page.locator('[data-tree-tab=scenes]').click();page.locator('#sceneList [data-project-node]').click();page.locator('[data-project-setting=resolution]').select_option('auto');page.locator('#savingIndicator').wait_for(state='hidden');page.locator('[data-tree-tab=hierarchy]').click()
            print('Packaged Play: portrait manifest, simulated child state, authoring locked, Stop byte-identical',flush=True)
            if os.environ.get('XE_PLAY_STRESS')=='1':
                before=scene_path.read_bytes();start=__import__('time').monotonic()
                counts=lambda:page.evaluate('()=>[__testEngine.world.actants.size,__testEngine.world.guids.size,__testEngine.renderer.meshes.size,__testEngine.renderer.materials.size,__testEngine.scripts.records.size]')
                expected=counts()
                for i in range(100):
                    page.locator('#gamePlay').click();frame.wait_for();page.locator('#gameStop').click();frame.wait_for(state='detached');page.wait_for_function('__testEngine.running');assert counts()==expected
                assert scene_path.read_bytes()==before;print('Packaged Play/Stop stress JSON '+json.dumps({'cycles':100,'counts':expected,'ms':(__import__('time').monotonic()-start)*1000}),flush=True)
            # Component authoring, actual HTTP/disk persistence. Worker gameplay is covered separately.
            def add_gameplay(kind):
                panel=page.locator('#inspector section[data-section="Añadir componente"]');

                panel.locator('select').select_option(kind);panel.locator('button').click();page.locator('#savingIndicator').wait_for(state='hidden')
            def saved_component(kind):return json.loads(scene_path.read_text())['entities'][guid]['components'].get(kind)
            add_gameplay('rigidbody');assert saved_component('rigidbody')['type']=='dynamic'
            rb=page.locator('#inspector details[data-section="rigidbody"]');mass=rb.locator('label').filter(has_text='mass').locator('input');mass.fill('2');mass.press('Tab');page.locator('#savingIndicator').wait_for(state='hidden');assert saved_component('rigidbody')['mass']==2
            page.locator('#menubar summary').nth(1).click();page.locator('#undo').click();page.locator('#savingIndicator').wait_for(state='hidden');assert saved_component('rigidbody')['mass']==1
            page.locator('#menubar summary').nth(1).click();page.locator('#redo').click();page.locator('#savingIndicator').wait_for(state='hidden');assert saved_component('rigidbody')['mass']==2
            assert page.evaluate("id=>__testEngine.world.guids.get(id).getComponent('rigidbody').velocity===undefined",guid)
            authored=scene_path.read_bytes();y=page.evaluate('id=>__testEngine.world.guids.get(id).transform.position[1]',guid)
            page.wait_for_timeout(100);assert page.evaluate('id=>__testEngine.world.guids.get(id).transform.position[1]',guid)==y
            page.locator('#gamePlay').click();frame.wait_for();assert not page.evaluate('__testEngine.running');page.locator('#gameStop').click();frame.wait_for(state='detached');page.wait_for_function('__testEngine.running');assert scene_path.read_bytes()==authored
            assert page.evaluate("id=>__testEngine.world.guids.get(id).transform.position[1]===0&&__testEngine.world.guids.get(id).getComponent('rigidbody').velocity===undefined",guid)
            rb.locator('summary button[data-icon=trash]').click();page.locator('#savingIndicator').wait_for(state='hidden');assert saved_component('rigidbody') is None
            add_gameplay('character');assert saved_component('character')['height']==1.8;cc=page.locator('#inspector details[data-section="character"]');speed=cc.locator('label').filter(has_text='speed').filter(has_not_text='jump').locator('input');speed.fill('3');speed.press('Tab');page.locator('#savingIndicator').wait_for(state='hidden');assert saved_component('character')['speed']==3
            cc.locator('label').filter(has_text='playerInput').locator('input').check();page.locator('#savingIndicator').wait_for(state='hidden');assert saved_component('character')['playerInput'] is True
            cc.locator('label').filter(has_text='cameraRelative').locator('input').check();page.locator('#savingIndicator').wait_for(state='hidden');assert saved_component('character')['cameraRelative'] is True
            page.locator(f'#tree .tree-row[data-guid="{camera_guid}"] .tree-label').click()
            add=page.locator('#inspector section[data-section="Añadir componente"]')
            add.locator('select').select_option('cameraController');add.locator('button:not([data-paste-component])').click();page.locator('#savingIndicator').wait_for(state='hidden')
            follow=page.locator('#inspector details[data-section="cameraController"]')
            follow.locator('label').filter(has_text='mode').locator('select').select_option('thirdPerson');page.locator('#savingIndicator').wait_for(state='hidden')
            follow.locator('label').filter(has_text='target').locator('button').click();page.locator('#materialDialog').wait_for(state='visible')
            page.locator('#materialFilter').fill(guid);page.locator(f'#materialChoices button[data-id="{guid}"]').click();page.locator('#applyMaterial').click();page.locator('#savingIndicator').wait_for(state='hidden')
            authored=scene_path.read_bytes();config=json.loads(authored)['entities'][camera_guid];assert config['components']['cameraController']['target']==guid and config['components']['cameraController']['mode']=='thirdPerson'
            page.locator('#gamePlay').click();frame.wait_for();assert not page.evaluate('__testEngine.running');page.locator('#gameStop').click();frame.wait_for(state='detached');page.wait_for_function('__testEngine.running');assert scene_path.read_bytes()==authored
            assert page.evaluate("([id,p])=>__testEngine.world.guids.get(id).transform.position.every((v,i)=>Math.abs(v-p[i])<.001)",[camera_guid,config['position']])
            follow.locator('label').filter(has_text='mode').locator('select').select_option('wasdFly');page.locator('#savingIndicator').wait_for(state='hidden')
            follow.locator('label').filter(has_text='mode').locator('select').select_option('fixed');page.locator('#savingIndicator').wait_for(state='hidden')
            print('Camera Controller: virtual target selection, authored modes and packaged Play, disk unchanged',flush=True)
            page.locator(f'#tree .tree-row[data-guid="{guid}"] .tree-label').click()
            cc.locator('summary button[data-icon=trash]').click();page.locator('#savingIndicator').wait_for(state='hidden');assert saved_component('character') is None
            print('Gameplay components: inspector, autosave, undo/redo, isolated Play, Stop byte-identical',flush=True)


            page.locator('[data-tree-tab=scenes]').click();assert page.locator('#sceneList button .count').inner_text()==page.locator('#actantCount').inner_text();assert page.locator('#addScene').evaluate("el=>el.closest('.panel-tools').previousElementSibling.id==='sceneList'");page.locator('#sceneList button[data-scene-node]').first.click();check_inspector('Scene');page.locator('[data-tree-tab=hierarchy]').click()
            if os.environ.get('EDITOR_HEADER_SCREENSHOT'):page.locator('header').screenshot(path=os.environ['EDITOR_HEADER_SCREENSHOT'])
            print('New UI: logo, unified audit, cursor protection, placement, scene count, inspector header passed',flush=True)
            with page.expect_file_chooser() as chooser:page.locator('#importAssets').click()
            chooser.value.set_files({'name':'pending.txt','mimeType':'text/plain','buffer':b'pending'})
            page.locator('#assets .asset-item').filter(has_text='pending.txt').wait_for();assert (project/'assets/pending.txt').read_bytes()==b'pending';page.locator('#assets .asset-item').filter(has_text='pending.txt').click();check_inspector('File')
            # Actual disk folder navigation, including nested folders, grid/detail modes and parent entry.
            (project/'assets'/'nested'/'child').mkdir(parents=True);page.locator('#refreshAssets').click();folder=page.locator('#assets .asset-item').filter(has_text='nested');folder.wait_for();folder.click();assert page.locator('#assetUp').count()==0
            folder.dblclick();page.locator('#assets .asset-item').filter(has_text='child').dblclick();page.wait_for_function("document.querySelector('#assetPath').title==='Assets / nested/child'")
            page.locator('[data-asset-view=detail]').click();page.locator('#assetUp').dblclick();page.wait_for_function("document.querySelector('#assetPath').title==='Assets / nested'")
            page.locator('#assetUp').dblclick();page.wait_for_function("!document.getElementById('assetUp')");page.locator('[data-asset-view=grid]').click()
            print('UI: one-line toolbar, disk folders, double click and parent, hierarchy count/filter, context menu, Actante, centralized bug audit passed',flush=True)
            imports=[];page.on('console',lambda msg: imports.append(json.loads(msg.text.removeprefix('Editor asset import JSON '))) if msg.text.startswith('Editor asset import JSON ') else None)
            # Genuine click => browser chooser. Verify cancel, multiple files, disk and registry.
            page.locator('#assets .asset-item').filter(has_text='nested').dblclick();page.wait_for_function("document.querySelector('#assetPath').title==='Assets / nested'")
            with page.expect_file_chooser() as cancelled:page.locator('#importAssets').click()
            cancelled.value.set_files([]);assert not (project/'assets/nested/first.txt').exists()
            first={'name':'first.txt','mimeType':'text/plain','buffer':b'first'}
            second={'name':'second.txt','mimeType':'text/plain','buffer':b'second'}
            with page.expect_file_chooser() as chooser:page.locator('#importAssets').click()
            chooser.value.set_files([first,second]);page.locator('#assets .asset-item').filter(has_text='second.txt').wait_for();page.wait_for_function("document.querySelector('#status').textContent.includes('2/2')")
            assert (project/'assets/nested/first.txt').read_bytes()==b'first';assert (project/'assets/nested/second.txt').read_bytes()==b'second'
            manifest=json.loads((project/'Test.xac').read_text());assert {'nested/first.txt','nested/second.txt'}<=set(manifest['assets'].values())
            # Collective asset movement uses one registry publication, not a loop of independent moves.
            scene_before=(project/'scenes/Main.json').read_bytes()
            for source,target in [('nested',''),('','nested')]:
                rows=page.locator('#assets .asset-item');first_row=rows.filter(has_text='first.txt');second_row=rows.filter(has_text='second.txt')
                first_row.click();second_row.click(modifiers=['Control']);assert page.locator('#assets .asset-item[aria-pressed=true]').count()==2
                assert page.locator('#inspector h3').inner_text()=='Assets seleccionados (2)'
                second_row.click(button='right');assert page.locator('#assets .asset-item[aria-pressed=true]').count()==2
                if source=='nested':
                    page.locator('#actantContextMenu button').filter(has_text='Consultar referencias').click()
                    page.locator('#assetReferenceDialog').wait_for(state='visible');report=page.locator('#assetReferenceReport').inner_text()
                    assert 'Referencias de la selección · 0' in report and 'assets/nested/first.txt' in report and 'assets/nested/second.txt' in report,report
                    page.locator('#assetReferenceDialog button').click();page.wait_for_function("document.getElementById('assetReferenceReport').textContent===''")
                    assert (project/'scenes/Main.json').read_bytes()==scene_before and json.loads((project/'Test.xac').read_text())==manifest
                    second_row.click(button='right')
                page.once('dialog',lambda d,target=target:d.accept(target));page.locator('#actantContextMenu button').filter(has_text='Mover selección').click()
                page.wait_for_function("folder=>document.querySelector('#assetPath').title===(folder?'Assets / '+folder:'') && document.querySelectorAll('#assets .asset-item[aria-pressed=true]').length===2",arg=target)
                for name in ['first.txt','second.txt']:
                    assert not (project/'assets'/source/name).exists();assert (project/'assets'/target/name).read_bytes()==name.split('.')[0].encode()
                assert (project/'scenes/Main.json').read_bytes()==scene_before
            assert json.loads((project/'Test.xac').read_text())==manifest
            print('Asset multi-selection and collective move: persistent IDs, exact file bytes and scene unchanged',flush=True)
            # Duplicate and unsupported file do not abort following valid file; no overwrite.
            with page.expect_file_chooser() as chooser:page.locator('#importAssets').click()
            chooser.value.set_files([{'name':'first.txt','mimeType':'text/plain','buffer':b'overwrite'}, {'name':'bad.exe','mimeType':'application/octet-stream','buffer':b'bad'}, {'name':'third.txt','mimeType':'text/plain','buffer':b'third'}])
            page.locator('#importDialog').wait_for(state='visible');msg=page.locator('#importErrors').inner_text();assert '1/3' in msg and 'first.txt' in msg and 'bad.exe' in msg,msg
            assert (project/'assets/nested/first.txt').read_bytes()==b'first';assert (project/'assets/nested/third.txt').read_bytes()==b'third';assert not (project/'assets/nested/bad.exe').exists();page.locator('#importDialog button[value=cancel]').click()
            # Actual browser File drop events; malformed GLB rejected, valid sibling saved.
            page.evaluate("""()=>{const data=new DataTransfer();data.items.add(new File([new Uint8Array(5)],'huge.glb'));data.items.add(new File(['dropped'],'drop.txt'));const el=document.querySelector('#assetPanel');for(const type of ['dragover','drop']){const ev=new DragEvent(type,{dataTransfer:data,bubbles:true,cancelable:true});if(el.dispatchEvent(ev))throw Error('File drop default not prevented');}}""")
            page.locator('#importDialog').wait_for(state='visible');assert 'GLB' in page.locator('#importErrors').inner_text();assert (project/'assets/nested/drop.txt').read_bytes()==b'dropped';assert not (project/'assets/nested/huge.glb').exists();page.locator('#importDialog button[value=cancel]').click()
            assert len(imports)==3,imports;assert imports[0]['passed'] and not imports[1]['passed'] and not imports[2]['passed'];assert all(i['refreshed'] for i in imports);print('Import button regression JSON '+json.dumps(imports),flush=True)
            page.locator('#assetUp').dblclick();page.wait_for_function("!document.getElementById('assetUp')")


            with page.expect_file_chooser() as chooser:
                page.locator('#importAssets').click()
            chooser.value.set_files(str(root/'editor/audits/assets/lod-sample.glb'))
            package=page.locator('#assets .asset-item').filter(has_text='lod-sample');package.wait_for()
            # Warm the newly imported package while the user is still in its parent.
            page.wait_for_function("(__testEngine.__previewCaptures??[]).some(c=>c.subjects.includes('Preview primitive'))")
            package.dblclick();glb_row=page.locator('#assets .asset-item').filter(has_text='lod-sample.glb');glb_row.wait_for()
            mesh=page.locator('#assets .asset-item').filter(has_text='.mesh.json').first
            glb_row.locator('canvas.asset-preview-thumb').wait_for();mesh.locator('canvas.asset-preview-thumb').wait_for()
            print('Import prewarming and folder thumbnails appeared without selection',flush=True)
            before=page.evaluate('()=>[__testEngine.world.actants.size,__testEngine.renderer.meshes.size,__testEngine.renderer.materials.size]');glb_row.click();page.locator('#inspector canvas.asset-preview').wait_for();assert page.locator('#inspector canvas.asset-preview').evaluate('el=>el.width===256&&el.height===256');assert glb_row.locator('canvas.asset-preview-thumb').evaluate('el=>el.width===64&&el.height===64');assert page.evaluate('()=>[__testEngine.world.actants.size,__testEngine.renderer.meshes.size,__testEngine.renderer.materials.size]')==before
            assert page.locator('#inspector button').filter(has_text='Inspeccionar modelo').count()==0;assert page.locator('#inspector button').filter(has_text='Mover o renombrar').count()==0;assert page.locator('#inspector button').filter(has_text='Previsualizar 3D').count()==0;check_inspector('GLB');assert page.evaluate('()=>__testEngine.renderer.textureManager.report().residentBytes')==0
            assert page.evaluate('()=>__testEngine.__previewCaptures.some(c=>c.size===256&&!c.subjects.includes("Floor")) && __testEngine.running')
            page.evaluate('()=>{__testEngine.__previewCapture=null}')
            glb_row.click();page.locator('#inspector canvas.asset-preview').wait_for();assert page.evaluate('()=>__testEngine.__previewCapture===null')
            mesh.click();page.locator('#inspector canvas.asset-preview').wait_for();assert page.evaluate('()=>__testEngine.__previewCaptures.some(c=>c.subjects.every(s=>s==="Preview primitive"))');assert page.locator('#inspector button').filter(has_text='Mover o renombrar').count()==0;page.locator('#inspector').get_by_text('Vértices',exact=True).wait_for();check_inspector('Mesh')
            glb_id=glb_row.locator('[data-preview-id]').get_attribute('data-preview-id')
            page.evaluate("""id=>{const original=window.fetch;window.__previewAbort=false;window.__previewReads=0;window.__wheelSave=false;window.fetch=async(u,o)=>{if(typeof o.body==='string'){const {op,data}=JSON.parse(o.body);if(op==='sceneSave'&&data.editorViewport&&!Object.hasOwn(data,'document'))window.__wheelSave=true;if(op==='previewRead'&&data.id===id){window.__previewReads++;window.__previewPending=true;await new Promise((resolve,reject)=>{window.__releasePreview=resolve;o.signal.addEventListener('abort',()=>{window.__previewAbort=true;reject(o.signal.reason)},{once:true});});}}return original(u,o);};window.__restorePreviewFetch=()=>window.fetch=original;}""",glb_id)
            glb_row.click();page.wait_for_function('window.__previewPending')
            # A pending preview cache read is not an authoring transaction. The
            # editor camera is independent of the temporary capture camera.
            before_preview_wheel=page.evaluate(pose_js)
            page.locator('#sceneCanvas').evaluate("c=>c.dispatchEvent(new WheelEvent('wheel',{deltaY:-30,cancelable:true}))")
            after_preview_wheel=page.evaluate(pose_js)
            glb_row.click();mesh.click();glb_row.click();assert page.evaluate('window.__previewReads===1&&!window.__previewAbort');mesh.click();page.evaluate('()=>window.__releasePreview()');page.locator('#inspector canvas.asset-preview').wait_for();assert page.evaluate('window.__previewReads===1&&!window.__previewAbort');assert '.mesh.json' in page.locator('#inspector canvas.asset-preview').get_attribute('aria-label');
            assert after_preview_wheel!=before_preview_wheel, 'Viewport wheel discarded during pending previewRead'
            page.wait_for_function('window.__wheelSave');page.locator('#savingIndicator').wait_for(state='hidden');page.evaluate('()=>window.__restorePreviewFetch()');glb_row.click();page.locator('#inspector canvas.asset-preview').wait_for()
            assert json.loads((project/'scenes/Main.json').read_text())['editorViewport']==after_preview_wheel
            print('Viewport wheel during pending previewRead: accepted and persisted',flush=True)
            print('DOM scheduling: same active ID reused, latest selection promoted, no stale Inspector image',flush=True)
            # Interactive view is a separate queued capture, not a cached thumbnail rewrite.
            surface=page.locator('#inspector .preview-surface');surface.wait_for();assert page.locator('[data-preview-view]').count()==0
            surface.scroll_into_view_if_needed();box=surface.bounding_box();before=page.evaluate('()=>__testEngine.__previewCaptures.length');page.mouse.move(box['x']+box['width']/2,box['y']+box['height']/2);page.mouse.down();page.mouse.move(box['x']+box['width']/2+35,box['y']+box['height']/2+15,steps=4);page.mouse.up();page.mouse.wheel(0,-150);page.wait_for_function('(n)=>__testEngine.__previewCaptures.length>n',arg=before);page.wait_for_timeout(300);surface.dblclick();page.wait_for_timeout(300)
            # Identical poses at reset and zoom limits must not schedule GPU captures.
            interactive=[];page.on('console',lambda msg:interactive.append(json.loads(msg.text.removeprefix('Editor interactive preview JSON '))) if msg.text.startswith('Editor interactive preview JSON ') else None)
            surface.evaluate("el=>el.dispatchEvent(new WheelEvent('wheel',{deltaY:-10000,cancelable:true}))")
            page.wait_for_timeout(300);assert interactive;start=len(interactive)
            for _ in range(10):
                surface.evaluate("el=>el.dispatchEvent(new WheelEvent('wheel',{deltaY:-100,cancelable:true}))");page.wait_for_timeout(150)
            at_limit=len(interactive)-start
            surface.evaluate("el=>el.dispatchEvent(new MouseEvent('dblclick'))");page.wait_for_timeout(300);assert len(interactive)>start+at_limit
            start=len(interactive)
            for _ in range(10):
                surface.evaluate("el=>el.dispatchEvent(new MouseEvent('dblclick'))");page.wait_for_timeout(150)
            at_reset=len(interactive)-start
            print('Interactive no-op captures JSON '+json.dumps({'zoomLimit':at_limit,'reset':at_reset}),flush=True)
            assert at_limit==at_reset==0
            page.evaluate('()=>{__testEngine.__previewCapture=null}');glb_row.click();page.locator('#inspector canvas.asset-preview').wait_for();assert page.evaluate('()=>__testEngine.__previewCapture===null')

            # Force misses only in the test bridge; same model, same real disk/HTTP, simulated GPU.
            times=page.evaluate("""async id=>{const original=window.fetch,results={hit:[],miss:[]};let bypass=false;window.fetch=async(u,o)=>{const response=await original(u,o);if(bypass&&typeof o.body==='string'&&JSON.parse(o.body).op==='previewRead'){const key=response.headers.get('x-webgpu-preview-key')??(await response.json()).key;return new Response(JSON.stringify({key,base64:null}),{headers:{'Content-Type':'application/json'}});}return response;};try{for(let i=0;i<10;i++){for(const mode of ['miss','hit']){bypass=mode==='miss';const old=document.querySelector('#inspector canvas.asset-preview'),start=performance.now();document.querySelector(`[data-preview-id="${id}"]`).closest('button').click();while(!document.querySelector('#inspector canvas.asset-preview')||document.querySelector('#inspector canvas.asset-preview')===old){if(performance.now()-start>5000)throw Error('Preview timed out');await new Promise(r=>setTimeout(r,5));}results[mode].push(performance.now()-start);}}return results;}finally{window.fetch=original;}}""",glb_id)
            print('3D cache A/B JSON '+json.dumps({mode:{'samples':len(values),'p50Ms':sorted(values)[4],'p95Ms':sorted(values)[9]} for mode,values in times.items()}),flush=True)

            page.locator('#inspector button').filter(has_text='Añadir a escena').click();page.wait_for_function("document.querySelector('#status').textContent.includes('Asset aplicado')")
            assert 'lod-sample.glb' in page.locator('#tree').inner_text()
            # Reimport a resident model: keep the scene and IDs, replace source bytes.
            original=(root/'editor/audits/assets/lod-sample.glb').read_bytes();edited=bytearray(original);json_size=struct.unpack_from('<I',edited,12)[0];doc=json.loads(edited[20:20+json_size]);a=doc['accessors'][doc['meshes'][0]['primitives'][0]['attributes']['POSITION']];offset=28+json_size+doc['bufferViews'][a['bufferView']].get('byteOffset',0)+a.get('byteOffset',0);struct.pack_into('<f',edited,offset,struct.unpack_from('<f',edited,offset)[0]+.125)
            ids_before=page.locator('#tree .tree-row').evaluate_all('rows=>rows.filter(r=>!r.textContent.includes("Cursor")).map(r=>r.dataset.guid)');registry_before=(project/'Test.xac').read_bytes();model_file=project/'assets/lod-sample/lod-sample.glb';count_before=page.locator('#actantCount').inner_text();reports=[]
            page.on('console',lambda msg:reports.append(json.loads(msg.text.removeprefix('Editor model reimport JSON '))) if msg.text.startswith('Editor model reimport JSON ') else None)
            page.on('dialog',lambda dialog:dialog.accept())
            glb_row.click();page.locator('#inspector canvas.asset-preview').wait_for()
            page.evaluate("()=>{const e=[...__testEngine.world.actants.values()].find(e=>e.name==='lod-sample.glb'&&e.active);const stack=[e];while(stack.length){const node=stack.pop(),r=node.getComponent('render');if(r){window.__oldReimportMesh=r.mesh;break;}stack.push(...node.children);}}")
            # Inject a server failure after staging; original scene and file stay intact.
            page.evaluate("""()=>{const original=window.fetch;window.fetch=(u,o)=>{if(o.headers['X-WebGPU-Asset-Meta']&&JSON.parse(decodeURIComponent(o.headers['X-WebGPU-Asset-Meta'])).op==='modelReimport'&&!JSON.parse(decodeURIComponent(o.headers['X-WebGPU-Asset-Meta'])).data.preview)return Promise.resolve(new Response(JSON.stringify({error:'Injected reimport failure'}),{status:400,headers:{'Content-Type':'application/json'}}));return original(u,o);};window.__restoreReimport=()=>window.fetch=original;}""")
            with page.expect_file_chooser() as chooser:page.locator('#inspector button').filter(has_text='Reimportar GLB').click()
            chooser.value.set_files({'name':'edited.glb','mimeType':'model/gltf-binary','buffer':bytes(edited)})
            page.wait_for_function("document.querySelector('#status').textContent.includes('Injected reimport failure')");assert model_file.read_bytes()==original;assert page.locator('#actantCount').inner_text()==count_before;assert page.evaluate('()=>__testEngine.renderer.meshes.has(window.__oldReimportMesh)');page.evaluate('()=>window.__restoreReimport()')
            with page.expect_file_chooser() as chooser:page.locator('#inspector button').filter(has_text='Reimportar GLB').click()
            chooser.value.set_files({'name':'edited.glb','mimeType':'model/gltf-binary','buffer':bytes(edited)})
            page.wait_for_function("document.querySelector('#status').textContent==='Modelo reimportado'");assert model_file.read_bytes()==edited;assert (project/'Test.xac').read_bytes()==registry_before;assert page.locator('#actantCount').inner_text()==count_before;assert 'lod-sample.glb' in page.locator('#tree').inner_text();assert reports[-1]['passed'] and reports[-1]['sceneRebuilt'];assert page.evaluate("()=>!__testEngine.renderer.meshes.has(window.__oldReimportMesh)&&[...__testEngine.renderer.meshes].some(m=>Math.abs(Math.abs(m.firstVertex-window.__oldReimportMesh.firstVertex)-.125)<1e-6)");assert page.locator('#tree .tree-row').evaluate_all('rows=>rows.filter(r=>!r.textContent.includes("Cursor")).map(r=>r.dataset.guid)')==ids_before;print('Reimport regression JSON '+json.dumps(reports),flush=True)
            page.locator('#tree .tree-label').filter(has_text='Cube').first.click()
            # Stress model catalogue before any GLB is loaded; filtering and cancel never import it.
            page.evaluate("""()=>{const original=window.fetch;window.fetch=async(u,o)=>{if(typeof o?.body==='string'&&JSON.parse(o.body).op==='modelAssets')return new Response(JSON.stringify(Array.from({length:10000},(_,i)=>({id:'test-'+i,path:'Virtual/Model '+String(i).padStart(5,'0')+'.glb'}))),{headers:{'Content-Type':'application/json'}});return original(u,o);};window.__restoreCatalogue=()=>window.fetch=original;}""")
            model_picker=page.locator('#inspector button[data-icon=open-project][aria-label="Elegir modelo del proyecto…"]');model_picker.click();page.locator('#materialDialog').wait_for(state='visible');page.locator('#materialFilter').fill('.glb');assert int(page.locator('#materialCount').inner_text())==10000
            model_rows=[]
            for fraction in [0,.25,.5,.75,1]:
                page.locator('#materialChoices').evaluate('(el,f)=>el.scrollTop=f*el.scrollHeight',fraction);page.wait_for_timeout(80);model_rows.append(page.locator('#materialChoices button').count())
            assert max(model_rows)<100 and min(model_rows)>0,model_rows
            page.locator('#materialChoices button').filter(has_text='Model 09999.glb').click();page.locator('#materialFilter').fill('Model 00001.glb');assert page.locator('#materialChoices button').count()==1 and page.locator('#applyMaterial').is_disabled()
            page.locator('#cancelMaterial').click();page.locator('#materialDialog').wait_for(state='hidden');page.evaluate('()=>__restoreCatalogue()')
            before_meshes=page.evaluate('()=>__testEngine.renderer.meshes.size');model_picker.click();page.locator('#materialDialog').wait_for(state='visible');page.locator('#materialFilter').fill('.glb');assert page.locator('#materialChoices button').count()==1;page.locator('#applyMaterial').click();page.wait_for_function("document.querySelector('#materialDialog h2').textContent.includes('Elegir malla')");assert page.locator('#materialChoices button').count()>0
            page.locator('#cancelMaterial').click();page.locator('#materialDialog').wait_for(state='hidden');page.wait_for_function('n=>__testEngine.renderer.meshes.size===n',arg=before_meshes)
            model_picker.click();page.locator('#materialDialog').wait_for(state='visible');page.locator('#applyMaterial').click();page.wait_for_function("document.querySelector('#materialDialog h2').textContent.includes('Elegir malla')");page.locator('#applyMaterial').click();page.locator('#materialDialog').wait_for(state='hidden');assert page.locator('#inspector [data-mesh-id]').get_attribute('data-mesh-id').startswith('asset-')
            page.locator('#inspector [data-mesh-id] + button[data-icon=open-project]').click();page.locator('#materialDialog').wait_for(state='visible');assert page.locator('#materialChoices [aria-pressed=true]').count()==1;page.locator('#cancelMaterial').click();page.locator('#materialDialog').wait_for(state='hidden')
            print('Model catalogue virtual DOM JSON '+json.dumps({'entries':10000,'mountedRows':model_rows,'cancelReleased':True}),flush=True)
            check_inspector('Render');print('Project model mesh picker applied a real GLB resource',flush=True)

            page.locator('#menubar summary').first.click();page.locator('#save').click();page.wait_for_function("document.querySelector('#status').textContent.includes('Guardado')")
            scene=json.loads((project/'scenes/Main.json').read_text());ids=[e['components']['render']['mesh'] for e in scene['entities'].values() if 'render' in e['components']];assert any(x.startswith('asset-') for x in ids)
            model_id=next(k for k,v in json.loads((project/'Test.xac').read_text())['assets'].items() if v.endswith('/lod-sample.glb'));page.evaluate("async data=>{const r=await fetch('/__editor/project',{method:'POST',headers:{'Content-Type':'application/json','X-WebGPU-Editor':'1'},body:JSON.stringify({op:'assetMove',data})});if(!r.ok)throw Error(await r.text());}",{'project':str(project),'id':model_id,'folder':'','name':'renamed.glb'});assert not (project/'assets/lod-sample/lod-sample.glb').exists();assert (project/'assets/renamed.glb').exists()
            # Reopen the same persistent project via the UI (fresh page state).
            page=restart(page);page.locator('#assets .asset-item').filter(has_text='renamed.glb').wait_for();assert 'lod-sample.glb' in page.locator('#tree').inner_text()
            page.locator('#newAsset').click();page.locator('#assetForm [name=kind]').select_option('material');page.locator('#assetForm [name=name]').fill('Blue');page.locator('#assetForm [type=submit]').click();page.locator('#assetDialog').wait_for(state='hidden');page.locator('#tree .tree-label').filter(has_text='Cube').first.click();page.locator('#assets .asset-item').filter(has_text='Blue.mat').click();page.locator('#inspector canvas.asset-preview').wait_for();assert page.locator('#assets .asset-item').filter(has_text='Blue.mat').locator('canvas.asset-preview-thumb').count()==1;assert page.locator('#inspector canvas.asset-preview').evaluate('el=>{const p=el.getContext("2d").getImageData(0,0,1,1).data,id=p[0]+256*p[1]+65536*p[2];return __testEngine.__previewCaptures[id-1]?.subjects.join()==="Asset preview"}');page.locator('#inspector fieldset').wait_for();page.locator('#assets .asset-item').filter(has_text='renamed.glb').locator('canvas.asset-preview-thumb').wait_for();page.evaluate("()=>{window.__independentThumb=[...document.querySelectorAll('#assets .asset-item')].find(b=>b.textContent.includes('renamed.glb')).querySelector('canvas')}");page.locator('#inspector fieldset label').filter(has_text='metallic').locator('input').fill('.8');page.locator('#inspector fieldset label').filter(has_text='metallic').locator('input').press('Tab');page.wait_for_function("document.querySelector('#status').textContent.includes('Material guardado')");assert json.loads((project/'assets/Blue.mat').read_text())['metallic']==.8;page.locator('#assets .asset-item').filter(has_text='Blue.mat').locator('canvas.asset-preview-thumb').wait_for();assert page.evaluate("()=>window.__independentThumb.isConnected&&[...document.querySelectorAll('#assets .asset-item')].find(b=>b.textContent.includes('renamed.glb')).querySelector('canvas')===window.__independentThumb");check_inspector('Material');print('Material 3D preview UI and selective thumbnail invalidation passed (simulated GPU)',flush=True)
            # Reset a material field through the same actual contextual menu used for TRS.
            metal=page.locator('#inspector fieldset label').filter(has_text='metallic').locator('input')
            before_material=json.loads((project/'assets/Blue.mat').read_text());metal.click(button='right');page.get_by_role('menuitem',name='Restablecer valor sugerido').click();page.wait_for_function("!document.querySelector('#inspector fieldset').disabled && document.querySelector('#status').textContent.includes('Material guardado')")
            after_material=json.loads((project/'assets/Blue.mat').read_text());assert after_material=={**before_material,'metallic':0},(before_material,after_material)
            before_bytes=(project/'assets/Blue.mat').read_bytes();before_mtime=(project/'assets/Blue.mat').stat().st_mtime_ns
            metal.click(button='right');page.get_by_role('menuitem',name='Restablecer valor sugerido').click();assert (project/'assets/Blue.mat').read_bytes()==before_bytes and (project/'assets/Blue.mat').stat().st_mtime_ns==before_mtime
            print('Material reset: actual contextual menu, persisted single property and no-op repeat passed',flush=True)
            page.locator('#inspector canvas.asset-preview').wait_for();assert page.locator('[data-preview-view]').count()==0;assert page.locator('#inspector button:not([data-material-map]):not([data-clear-material-map])').count()==0;assert page.locator('#inspector details.material-section').count()==7;assert page.locator('#inspector').evaluate("el=>el.firstElementChild.classList.contains('material-preview') && el.querySelector('canvas').compareDocumentPosition(el.querySelector('fieldset')) & Node.DOCUMENT_POSITION_FOLLOWING");page.locator('#tree .tree-label').filter(has_text='Cube').first.click();blue_id=next(k for k,v in json.loads((project/'Test.xac').read_text())['assets'].items() if v=='Blue.mat');page.locator('#inspector button[data-material-id] + button[data-icon=open-project]').click();page.locator('#materialDialog').wait_for(state='visible');page.locator(f'#materialChoices button[data-id="{blue_id}"]').click();page.locator('#applyMaterial').click();page.locator('#materialDialog').wait_for(state='hidden');assert page.locator('#inspector button[data-material-id]').get_attribute('data-material-id')==blue_id;page.locator('#menubar summary').first.click();page.locator('#save').click();page.wait_for_function("document.querySelector('#status').textContent.includes('Guardado')");scene=json.loads((project/'scenes/Main.json').read_text());assert any(e['components'].get('render',{}).get('material','').startswith('asset-') for e in scene['entities'].values())
            # Stress the real material picker with 10k synthetic catalogue metadata entries, no GPU loading.
            page.evaluate("""()=>{const original=window.fetch;window.fetch=async(u,o)=>{if(typeof o?.body==='string'&&JSON.parse(o.body).op==='materialAssets')return new Response(JSON.stringify(Array.from({length:10000},(_,i)=>({id:'test-'+i,path:'Virtual/Material '+String(i).padStart(5,'0')+'.mat'}))),{headers:{'Content-Type':'application/json'}});return original(u,o);};window.__restoreCatalogue=()=>window.fetch=original;}""")
            before=page.evaluate('()=>__testEngine.renderer.materials.size');page.locator('#inspector button[data-material-id] + button[data-icon=open-project]').click();page.locator('#materialDialog').wait_for(state='visible');assert int(page.locator('#materialCount').inner_text())>=10000
            samples=[]
            for fraction in [0,.25,.5,.75,1]:
                page.locator('#materialChoices').evaluate('(el,f)=>el.scrollTop=f*el.scrollHeight',fraction);page.wait_for_timeout(60);samples.append(page.locator('#materialChoices button').count())
            assert max(samples)<100,samples
            last=page.locator('#materialChoices button').filter(has_text='Material 09999.mat');last.click();assert last.get_attribute('aria-pressed')=='true';page.locator('#materialFilter').fill('Material 00001.mat');assert page.locator('#materialChoices button').count()==1 and page.locator('#applyMaterial').is_disabled()
            page.locator('#cancelMaterial').click();page.locator('#materialDialog').wait_for(state='hidden');page.evaluate('()=>{__restoreCatalogue();}');assert page.evaluate('()=>__testEngine.renderer.materials.size')==before
            print('Material catalogue virtual DOM JSON '+json.dumps({'syntheticEntries':10000,'mountedRows':samples,'maxRows':max(samples),'residentMaterialsBefore':before,'residentMaterialsAfter':before}),flush=True)
            # A material placed on disk in a non-open folder is discoverable without loading it.
            folder=project/'assets/nested';(folder/'Cold.mat').write_text(json.dumps({'version':1,'baseColor':[1,0,0,1],'roughness':.2,'metallic':.4}));(folder/'Broken.mat').write_text('invalid')
            picker=page.locator('#inspector button[data-material-id]');before=page.evaluate('()=>__testEngine.renderer.materials.size');page.locator('#inspector button[data-material-id] + button[data-icon=open-project]').click();page.locator('#materialDialog').wait_for(state='visible');assert page.evaluate('()=>__testEngine.renderer.materials.size')==before
            page.locator('#materialFilter').fill('broken.mat');page.locator('#materialChoices button').click();page.locator('#applyMaterial').click();page.locator('#materialDialog .dialog-error').wait_for(state='visible');assert page.evaluate('()=>__testEngine.renderer.materials.size')==before
            page.locator('#cancelMaterial').click();page.locator('#materialDialog').wait_for(state='hidden');assert picker.get_attribute('data-material-id')==blue_id
            page.locator('#inspector button[data-material-id] + button[data-icon=open-project]').click();page.locator('#materialDialog').wait_for(state='visible');page.locator('#materialFilter').fill('cold.mat');cold=page.locator('#materialChoices button').get_attribute('data-id');page.locator('#materialChoices button').click();page.locator('#applyMaterial').click();page.locator('#materialDialog').wait_for(state='hidden');assert picker.get_attribute('data-material-id')==cold;assert page.evaluate('()=>__testEngine.renderer.materials.size')==before+1
            page.locator('#savingIndicator').wait_for(state='hidden');assert any(a['id']==cold and a['document']['metallic']==.4 for a in json.loads((project/'scenes/Main.json').read_text())['assets'])
            page.locator('#menubar summary').nth(1).click();page.locator('#undo').click();page.wait_for_function("id=>document.querySelector('#inspector button[data-material-id]')?.dataset.materialId===id",arg=blue_id)
            page.locator('#menubar summary').nth(1).click();page.locator('#redo').click();page.wait_for_function("id=>document.querySelector('#inspector button[data-material-id]')?.dataset.materialId===id",arg=cold)
            page.locator('#menubar summary').nth(1).click();page.locator('#undo').click();page.wait_for_function("id=>document.querySelector('#inspector button[data-material-id]')?.dataset.materialId===id",arg=blue_id)
            print('Material catalogue: cold load, invalid rollback, cancel, manifest, undo/redo passed',flush=True)
            # Real PNG decode and mip generation through the same manager as runtime.
            img=Path(tmp)/'color.png';img.write_bytes(png());page.locator('#assetFiles').set_input_files(str(img));page.locator('#assets .asset-item').filter(has_text='color.png').wait_for();page.locator('#assets .asset-item').filter(has_text='color.png').click();thumb=page.locator('#assets .asset-item').filter(has_text='color.png').locator('canvas.asset-preview-thumb');thumb.wait_for();assert thumb.evaluate("el=>el.width===2&&el.height===2&&el.getContext('2d').getImageData(0,0,1,1).data[0]===255");page.locator('#inspector canvas.asset-preview').wait_for();assert page.locator('#inspector canvas.asset-preview').evaluate("el=>el.width===2&&el.height===2&&el.getContext('2d').getImageData(0,0,1,1).data[0]===255");assert page.evaluate('()=>__testEngine.renderer.textureManager.report().residentBytes')==0;assert page.evaluate('()=>__testEngine.renderer.resourcePolicy.pendingDecodedBytes')==0;assert page.locator('#inspector button').count()==0;check_inspector('Texture');print('Real texture preview: 2x2 red pixels, zero engine texture residency or pending reservations',flush=True)
            # A 1024×512 image is downscaled to 256×128; repeat actual decoding, track elapsed time and reservations.
            def bigpng(w,h):
                def chunk(kind,data):return struct.pack('>I',len(data))+kind+data+struct.pack('>I',zlib.crc32(kind+data)&0xffffffff)
                return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',w,h,8,6,0,0,0))+chunk(b'IDAT',zlib.compress((b'\x00'+bytes([32,128,240,255])*w)*h))+chunk(b'IEND',b'')
            big=Path(tmp)/'preview.png';big.write_bytes(bigpng(1024,512));page.locator('#assetFiles').set_input_files(str(big));page.locator('#assets .asset-item').filter(has_text='preview.png').wait_for();page.locator('#assets .asset-item').filter(has_text='preview.png').click()
            thumb=page.locator('#assets .asset-item').filter(has_text='preview.png').locator('canvas.asset-preview-thumb');thumb.wait_for();assert thumb.evaluate('el=>el.width===64&&el.height===32');page.locator('#inspector canvas').wait_for();assert page.locator('#inspector canvas').evaluate('el=>el.width===256&&el.height===128');assert '1024 × 512 px' in page.locator('#inspector').inner_text()
            surface=page.locator('#inspector .preview-surface');surface.scroll_into_view_if_needed();surface.hover();page.mouse.wheel(0,-300);page.wait_for_function("document.querySelector('#inspector canvas.asset-preview').style.transform.includes('scale(1.82')");box=surface.bounding_box();page.mouse.move(box['x']+box['width']/2,box['y']+box['height']/2);page.mouse.down();page.mouse.move(box['x']+box['width']/2+15,box['y']+box['height']/2+10);page.mouse.up();assert page.locator('#inspector canvas.asset-preview').evaluate("el=>!el.style.transform.startsWith('translate(0px, 0px)')");surface.dblclick();assert page.locator('#inspector canvas.asset-preview').evaluate("el=>el.style.transform==='translate(0px, 0px) scale(1)'");print('Raster preview: mouse zoom/pan/reset; no new GPU texture',flush=True)
            times=page.evaluate("""async()=>{const button=[...document.querySelectorAll('#assets .asset-item')].find(b=>b.textContent.includes('preview.png')),times=[];for(let i=0;i<20;i++){const old=document.querySelector('#inspector canvas'),start=performance.now();button.click();let next;while(!(next=document.querySelector('#inspector canvas'))||next===old){if(performance.now()-start>5000)throw Error('Preview not refreshed');await new Promise(r=>setTimeout(r,10));}if(next.width!==256||next.height!==128)throw Error('Preview size');times.push(performance.now()-start);}return times;}""")
            assert page.evaluate('()=>__testEngine.renderer.textureManager.report().residentBytes')==0;assert page.evaluate('()=>__testEngine.renderer.resourcePolicy.pendingDecodedBytes')==0;assert page.evaluate('()=>__testEngine.renderer.resourcePolicy.pendingImportBytes')==0
            times.sort();print('Preview benchmark JSON '+json.dumps({'width':1024,'height':512,'previewWidth':256,'previewHeight':128,'samples':20,'p50Ms':times[9],'p95Ms':times[18],'p99Ms':times[19],'encodedBytes':big.stat().st_size,'rgbaSourceBytes':1024*512*4,'rgbaPreviewBytes':256*128*4,'engineTextureResidentBytes':0,'pendingImportBytes':0,'pendingDecodedBytes':0}),flush=True)
            page.locator('#assets .asset-item').filter(has_text='Blue.mat').click();page.locator('#inspector fieldset').wait_for()
            manifest=json.loads((project/'Test.xac').read_text());image_id=next(k for k,v in manifest['assets'].items() if v=='color.png')
            page.evaluate("""()=>{const original=window.fetch;window.fetch=async(u,o)=>{if(typeof o?.body==='string'&&JSON.parse(o.body).op==='textureAssets')return new Response(JSON.stringify(Array.from({length:10000},(_,i)=>({id:'test-'+i,path:'Virtual/Texture '+String(i).padStart(5,'0')+'.png'}))),{headers:{'Content-Type':'application/json'}});return original(u,o);};window.__restoreCatalogue=()=>window.fetch=original;}""")
            page.locator('#inspector [data-material-map=texture]').click();page.locator('#materialDialog').wait_for(state='visible');assert int(page.locator('#materialCount').inner_text())==10000
            texture_rows=[]
            for fraction in [0,.25,.5,.75,1]:
                page.locator('#materialChoices').evaluate('(el,f)=>el.scrollTop=f*el.scrollHeight',fraction);page.wait_for_timeout(80);texture_rows.append(page.locator('#materialChoices button').count())
            assert max(texture_rows)<100 and min(texture_rows)>0,texture_rows
            page.locator('#materialChoices button').filter(has_text='Texture 09999.png').click();page.locator('#materialFilter').fill('Texture 00001.png');assert page.locator('#materialChoices button').count()==1 and page.locator('#applyMaterial').is_disabled();page.locator('#cancelMaterial').click();page.locator('#materialDialog').wait_for(state='hidden');page.evaluate('()=>__restoreCatalogue()')
            print('Texture catalogue virtual DOM JSON '+json.dumps({'entries':10000,'mountedRows':texture_rows}),flush=True)
            # Texture drag uses registered GUID, not the dragged filename or a new catalogue.
            source=page.locator(f'#assets [data-asset-id="{image_id}"]');target=page.locator('#inspector [data-material-map=texture]')
            material_file=project/'assets/Blue.mat'
            source.drag_to(target)
            page.wait_for_function("id=>document.querySelector('#inspector [data-material-map=texture]')?.value===id && !document.querySelector('#inspector fieldset').disabled && document.querySelector('#status').textContent.includes('Material guardado')",arg=image_id)
            assert json.loads(material_file.read_text())['maps']=={'texture':image_id}
            assert not page.locator('#materialDialog').is_visible()
            saved_bytes=material_file.read_bytes();saved_mtime=material_file.stat().st_mtime_ns
            source.drag_to(target);page.wait_for_timeout(300)
            assert material_file.read_bytes()==saved_bytes and material_file.stat().st_mtime_ns==saved_mtime
            # A forged GUID is rejected by the existing project catalogue.
            page.evaluate("""()=>{const data=new DataTransfer();data.setData('application/x-webgpu-texture','missing-texture');document.querySelector('#inspector [data-material-map=texture]').dispatchEvent(new DragEvent('drop',{dataTransfer:data,bubbles:true,cancelable:true}));}""")
            page.wait_for_function("document.querySelector('#status').classList.contains('error')")
            assert material_file.read_bytes()==saved_bytes
            page.locator('#inspector [data-clear-material-map=texture]').click();page.wait_for_function("!document.querySelector('#inspector fieldset').disabled && document.querySelector('#status').textContent.includes('Material guardado')")
            assert not json.loads(material_file.read_text()).get('maps')
            print('Texture drag: real mouse, GUID validation, no-op and clear passed',flush=True)
            for slot in ['texture','normalMap']:
                page.locator(f'#inspector [data-material-map={slot}]').click();page.locator('#materialChoices button').filter(has_text='color.png').click();page.locator('#applyMaterial').click();page.wait_for_function("!document.querySelector('#inspector fieldset').disabled && document.querySelector('#status').textContent.includes('Material guardado')")
            page.wait_for_function("!document.querySelector('#inspector fieldset').disabled && document.querySelector('#status').textContent.includes('Material guardado')")
            saved=json.loads((project/'assets/Blue.mat').read_text());assert saved['maps']=={'texture':image_id,'normalMap':image_id}
            for slot in ['texture','normalMap']:
                swatch=page.locator(f'#inspector [data-material-map={slot}] canvas.material-texture-swatch');swatch.wait_for();assert swatch.evaluate('el=>el.width>0&&el.height>0&&Math.max(el.width,el.height)<=64')
            assert page.locator('#inspector .material-color-swatch').count()==3
            picker=page.locator('#inspector .material-color-swatch input[type=color]').first
            old_color=json.loads((project/'assets/Blue.mat').read_text())['baseColor'];old_hex=picker.input_value()
            picker.evaluate("el=>{el.value='#804020';el.dispatchEvent(new Event('change',{bubbles:true}));}");page.wait_for_function("!document.querySelector('#inspector fieldset').disabled && document.querySelector('#status').textContent.includes('Material guardado')")
            edited=json.loads((project/'assets/Blue.mat').read_text())['baseColor'];assert abs(edited[0]-.2158605001)<1e-7 and edited[3]==old_color[3],edited
            picker.evaluate("(el,hex)=>{el.value=hex;el.dispatchEvent(new Event('change',{bubbles:true}));}",old_hex);page.wait_for_function("!document.querySelector('#inspector fieldset').disabled && document.querySelector('#status').textContent.includes('Material guardado')")
            print('Native color picker: linear values and alpha persisted',flush=True)
            material_file=project/'assets/Blue.mat';before_stat=material_file.stat();before_bytes=material_file.read_bytes()
            # Confirm the same native picker value and same texture, without rewriting authoritative .mat.
            picker.evaluate("el=>el.dispatchEvent(new Event('change',{bubbles:true}))")
            page.locator('#inspector [data-material-map=texture]').click();page.locator('#materialChoices button').filter(has_text='color.png').click();page.locator('#applyMaterial').click();page.locator('#materialDialog').wait_for(state='hidden');page.wait_for_timeout(200)
            assert material_file.stat().st_mtime_ns==before_stat.st_mtime_ns and material_file.read_bytes()==before_bytes
            print('Unchanged material confirmations: no .mat rewrite',flush=True)

            assert page.locator('#inspector [data-material-map=texture] canvas').evaluate("el=>Array.from(el.getContext('2d').getImageData(0,0,1,1).data)")==page.locator('#inspector [data-material-map=normalMap] canvas').evaluate("el=>Array.from(el.getContext('2d').getImageData(0,0,1,1).data)")

            report=page.evaluate('()=>__testEngine.renderer.textureManager.report()');assert report['textures']==2 and report['residentBytes']==40 and report['sourceBytes']==40,report
            assert sorted(page.evaluate('()=>[...__testEngine.renderer.textureManager.handles].map(h=>h.format)'))==['rgba8unorm','rgba8unorm-srgb']
            page.locator('#assets .asset-item').filter(has_text='color.png').click(button='right');page.once('dialog',lambda d:d.accept('renamed.png'));page.locator('#actantContextMenu button').filter(has_text='Mover o renombrar').click();page.locator('#assets .asset-item').filter(has_text='renamed.png').wait_for()
            page=restart(page);page.locator('#assets .asset-item').filter(has_text='renamed.png').wait_for()
            assert page.evaluate('()=>__testEngine.renderer.textureManager.report().residentBytes')==40
            page.locator('#assets .asset-item').filter(has_text='Blue.mat').click();page.locator('#inspector fieldset').wait_for();page.locator('#inspector [data-clear-material-map=texture]').click();page.wait_for_function("!document.querySelector('#inspector fieldset').disabled");page.locator('#inspector [data-clear-material-map=normalMap]').click();page.wait_for_function("!document.querySelector('#inspector fieldset').disabled && document.querySelector('#status').textContent.includes('Material guardado')")
            assert page.locator('#inspector canvas.material-texture-swatch').count()==0
            assert page.evaluate('()=>__testEngine.renderer.textureManager.report().residentBytes')==0
            # Import actual GLBs with images, animations and skeleton in an existing destination.
            page.locator('#assets .asset-item').filter(has_text='nested').dblclick();page.wait_for_function("document.querySelector('#assetPath').title==='Assets / nested'")
            with page.expect_file_chooser() as chooser:page.locator('#importAssets').click()
            chooser.value.set_files([str(root/'editor/audits/assets/material-emissive.glb'),str(root/'editor/audits/assets/animated-robot.glb')])
            page.locator('#assets .asset-item').filter(has_text='animated-robot').wait_for();page.locator('#assets .asset-item').filter(has_text='animated-robot').dblclick()
            robot=page.locator('#assets .asset-item').filter(has_text='animated-robot.glb');robot.wait_for();robot.click();page.locator('#inspector canvas.asset-preview').wait_for();robot.locator('canvas.asset-preview-thumb').wait_for()
            walk=page.locator('#assets .asset-item').filter(has_text='animation_1');walk.click();page.locator('#inspector canvas.asset-preview').wait_for();walk.locator('canvas.asset-preview-thumb').wait_for();assert page.evaluate("()=>__testEngine.__previewCaptures.some(c=>c.clips?.some(x=>x.name==='Walk'&&x.time===.25))")
            anim=page.locator('#assets .asset-item').filter(has_text='animation_0');anim.wait_for();anim.click();page.locator('#inspector button').filter(has_text='Inspeccionar subasset').click();page.wait_for_function("document.querySelector('#inspector').innerText.includes('Canales')");check_inspector('Animation');page.locator('#assets .asset-item').filter(has_text='skeleton_0').click();check_inspector('Skeleton')
            assert (project/'assets/nested/animated-robot/animated-robot.glb').read_bytes()==(root/'editor/audits/assets/animated-robot.glb').read_bytes()
            robot.click();page.locator('#inspector button').filter(has_text='Añadir a escena').click();page.wait_for_function("document.querySelector('#status').textContent.includes('Asset aplicado')")
            assert page.locator('#tree .tree-label').filter(has_text='animated-robot.glb').count()==1
            # Undo keeps the model alive for redo; a new branch discards it if no other state refers to it.
            history_reports=[];page.on('console',lambda msg:history_reports.append(json.loads(msg.text.removeprefix('Editor history resources JSON '))) if msg.text.startswith('Editor history resources JSON ') else None)
            page.locator('#menubar summary').nth(1).click();page.locator('#undo').click();page.wait_for_function("![...document.querySelectorAll('#tree .tree-label')].some(e=>e.textContent.includes('animated-robot.glb'))")
            assert page.evaluate("()=>__testEngine.renderer.skinning.assets.size") == 1
            page.locator('#menubar summary').nth(1).click();page.locator('#redo').click();page.locator('#tree .tree-label').filter(has_text='animated-robot.glb').wait_for()
            page.locator('#menubar summary').nth(1).click();page.locator('#undo').click();page.wait_for_function("![...document.querySelectorAll('#tree .tree-label')].some(e=>e.textContent.includes('animated-robot.glb'))")
            page.locator('#primitiveMenu').click();page.locator('#create-group').click();page.wait_for_function("document.querySelector('#redo').disabled")
            assert page.evaluate("()=>__testEngine.renderer.skinning.assets.size") == 0
            assert history_reports and history_reports[-1]['released']>=1,history_reports
            # Reinsert, remove, and exceed the existing 24-state history without another scene switch.
            robot.click();page.locator('#inspector button').filter(has_text='Añadir a escena').click();page.wait_for_function("document.querySelector('#status').textContent.includes('Asset aplicado')")
            page.locator('#menubar summary').nth(1).click();page.locator('#remove').click();page.wait_for_function("![...document.querySelectorAll('#tree .tree-label')].some(e=>e.textContent.includes('animated-robot.glb'))")
            assert page.evaluate("()=>__testEngine.renderer.skinning.assets.size") == 1
            for i in range(24):
                name=page.locator('#inspector [data-section=Actante] input[type=text]').first
                name.fill('History '+str(i));name.press('Tab');page.wait_for_function("n=>[...__testEngine.world.actants.values()].some(e=>e.name===n)",arg='History '+str(i))
            page.wait_for_function("__testEngine.renderer.skinning.assets.size===0")
            assert len(history_reports)>=2,history_reports
            print('History resource eviction JSON '+json.dumps(history_reports),flush=True)
            # Repeated edits, Undo/Redo and disk writes after the history has saturated.
            # Test-only explicit GC: retained heap observations, not a leak threshold.
            if os.environ.get('XE_HISTORY_STRESS')=='1':
                cdp=page.context.new_cdp_session(page)
                def history_sample():
                    page.locator('#savingIndicator').wait_for(state='hidden')
                    cdp.send('HeapProfiler.collectGarbage')
                    heap=cdp.send('Runtime.getHeapUsage')
                    live=page.evaluate("()=>({entities:__testEngine.world.actants.size,guids:__testEngine.world.guids.size,meshes:__testEngine.renderer.meshes.size,materials:__testEngine.renderer.materials.size,skinAssets:__testEngine.renderer.skinning.assets.size})")
                    return {'heapUsedBytes':heap['usedSize'],'live':live}
                measurements=[history_sample()]
                for cycle in range(int(os.environ.get('XE_HISTORY_STRESS_CYCLES','4'))):
                    last=None
                    for step in range(4):
                        last='History cycle %d step %d'%(cycle,step)
                        name=page.locator('#inspector [data-section=Actante] input[type=text]').first
                        name.fill(last);name.press('Tab');page.locator('#savingIndicator').wait_for(state='hidden')
                        page.wait_for_function("n=>[...__testEngine.world.actants.values()].some(e=>e.name===n)",arg=last)
                    for command in ['undo','redo']:
                        for step in range(4):
                            page.locator('#menubar summary').nth(1).click();page.locator('#'+command).click()
                            page.locator('#savingIndicator').wait_for(state='hidden')
                    page.wait_for_function("n=>[...__testEngine.world.actants.values()].some(e=>e.name===n)",arg=last)
                    assert any(e['name']==last for e in json.loads((project/'scenes/Main.json').read_text())['entities'].values())
                    measurements.append(history_sample())
                    assert measurements[-1]['live']==measurements[0]['live'],measurements
                print('History repeated residency JSON '+json.dumps(measurements),flush=True)
                cdp.detach()
            robot.click();page.locator('#inspector button').filter(has_text='Añadir a escena').click();page.locator('#tree .tree-label').filter(has_text='animated-robot.glb').wait_for();page.locator('#inspector [data-section=Animación]').wait_for()
            assert page.locator('#inspector').locator('summary').all_text_contents()==['Actante','Transform','Animación']
            page.locator('#inspector select').select_option('1');page.wait_for_function("document.querySelector('#inspector select').value==='1'")
            slider=page.locator('#inspector input[type=range]');slider.evaluate("el=>{el.value=el.max;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));}")
            page.wait_for_function("[...document.querySelectorAll('#inspector button')].some(b=>b.textContent==='Reproducir'&&!b.disabled)")
            assert float(slider.input_value())==float(slider.get_attribute('max'))
            assert page.evaluate("()=>[...__testEngine.world.query('animator')].some(c=>c.clip.name==='Walk'&&c.playing===false&&c.loop===false&&c.seek===c.clip.duration)")
            page.locator('#inspector button').filter(has_text='Reproducir').click();page.wait_for_function("[...document.querySelectorAll('#inspector button')].some(b=>b.textContent==='Pausar'&&!b.disabled)")
            page.locator('#inspector button').filter(has_text='Pausar').click();page.wait_for_function("[...document.querySelectorAll('#inspector button')].some(b=>b.textContent==='Reproducir'&&!b.disabled)");page.locator('#inspector button').filter(has_text='Reproducir').click();page.wait_for_function("[...document.querySelectorAll('#inspector button')].some(b=>b.textContent==='Pausar'&&!b.disabled)");page.locator('#inspector button').filter(has_text='Detener animación').click();page.wait_for_function("[...document.querySelectorAll('#inspector button')].some(b=>b.textContent==='Reproducir'&&!b.disabled)");page.locator('#inspector button').filter(has_text='Reiniciar animación').click()
            check_inspector('Character')
            page.locator('#menubar summary').nth(1).click();page.locator('#undo').click();page.wait_for_function("document.querySelector('#inspector select')?.value==='0'")
            page.locator('#menubar summary').nth(1).click();page.locator('#redo').click();page.wait_for_function("document.querySelector('#inspector select')?.value==='1'")
            page.locator('#menubar summary').nth(1).click();page.locator('#duplicate').click();page.wait_for_function("[...document.querySelectorAll('#tree .tree-label')].filter(e=>e.textContent.includes('animated-robot.glb')).length===2")
            page.locator('#menubar summary').nth(1).click();page.locator('#undo').click();page.wait_for_function("[...document.querySelectorAll('#tree .tree-label')].filter(e=>e.textContent.includes('animated-robot.glb')).length===1")
            page.locator('#savingIndicator').wait_for(state='hidden');assert sum('model' in e for e in json.loads((project/'scenes/Main.json').read_text())['entities'].values())==1
            page.locator('#menubar summary').nth(1).click();page.locator('#redo').click();page.wait_for_function("[...document.querySelectorAll('#tree .tree-label')].filter(e=>e.textContent.includes('animated-robot.glb')).length===2")
            page.locator('#savingIndicator').wait_for(state='hidden');assert sum('model' in e for e in json.loads((project/'scenes/Main.json').read_text())['entities'].values())==2
            page.locator('#menubar summary').first.click();page.locator('#save').click();page.wait_for_function("document.querySelector('#status').textContent.includes('Guardado')")
            saved=json.loads((project/'scenes/Main.json').read_text());models=[e for e in saved['entities'].values() if 'model' in e];assert len(models)==2 and all(not e['children'] and not e['components'] and e['model']['clip']==1 for e in models)
            print('Animated GLB placed, clip selection and playback controls, clip undo/redo, duplicate undo/redo and persistent source index passed',flush=True)
            # Reimport a changed Walk keyframe with two existing characters.
            robot_file=project/'assets/nested/animated-robot/animated-robot.glb';robot_edit=bytearray(robot_file.read_bytes());n=struct.unpack_from('<I',robot_edit,12)[0];j=json.loads(robot_edit[20:20+n]);a=j['accessors'][j['animations'][1]['samplers'][-1]['output']];at=28+n+j['bufferViews'][a['bufferView']].get('byteOffset',0)+a.get('byteOffset',0)+12;struct.pack_into('<f',robot_edit,at,struct.unpack_from('<f',robot_edit,at)[0]+.125)
            registry_before=(project/'Test.xac').read_bytes();page.on('dialog',lambda dialog:dialog.accept());robot.click();page.locator('#inspector canvas.asset-preview').wait_for()
            with page.expect_file_chooser() as chooser:page.locator('#inspector button').filter(has_text='Reimportar GLB').click()
            chooser.value.set_files({'name':'robot-edited.glb','mimeType':'model/gltf-binary','buffer':bytes(robot_edit)})
            page.wait_for_function("document.querySelector('#status').textContent==='Modelo reimportado'");assert robot_file.read_bytes()==robot_edit;assert (project/'Test.xac').read_bytes()==registry_before
            assert page.locator('#tree .tree-label').filter(has_text='animated-robot.glb').count()==2
            page.locator('#menubar summary').first.click();page.locator('#save').click();page.wait_for_function("document.querySelector('#status').textContent.includes('Guardado')")
            saved_after=json.loads((project/'scenes/Main.json').read_text());assert set(saved_after['entities'])==set(saved['entities']);assert sorted([e['model']['asset']+str(e['model']['clip']) for e in saved_after['entities'].values() if 'model' in e])==sorted([e['model']['asset']+str(e['model']['clip']) for e in models]);print('Animated reimport: two references and selected clip preserved',flush=True)


            page.locator('#assetUp').dblclick();page.locator('#assets .asset-item').filter(has_text='material-emissive').dblclick()
            texture=page.locator('#assets .asset-item').filter(has_text='texture_0');texture.wait_for();texture.click();page.locator('#inspector canvas.asset-preview').wait_for()
            mat=page.locator('#assets .asset-item').filter(has_text='material_0');mat.click();page.locator('#inspector fieldset').wait_for();page.locator('#inspector fieldset').wait_for();assert page.locator('#inspector fieldset select').count()==1 and page.locator('#inspector [data-material-map]').count()==7
            assert mat.locator('.asset-linked').count()==1
            original_mat=json.loads(next((project/'assets/nested/material-emissive').glob('material_0*.mat')).read_text());assert original_mat['guid'] and original_mat['gltf']['material']['extensions']['KHR_materials_emissive_strength']['emissiveStrength']==4
            provenance=page.locator('#inspector details').filter(has_text='Datos GLB originales');provenance.locator('summary').click();page.wait_for_function("Array.from(document.querySelectorAll('#inspector textarea')).some(el=>el.readOnly&&el.value.includes('KHR_materials_emissive_strength'))");assert json.loads(provenance.locator('textarea').input_value())==original_mat['gltf'];provenance.locator('summary').click()
            assert texture.locator('.asset-linked').count()==1
            glb=page.locator('#assets .asset-item').filter(has_text='material-emissive.glb');glb.click();page.locator('#inspector button').filter(has_text='Añadir a escena').click();page.wait_for_function("document.querySelector('#status').textContent.includes('Asset aplicado')")
            glb.click();page.locator('#inspector button').filter(has_text='Añadir a escena').click();page.wait_for_function("document.querySelector('#status').textContent.includes('Asset aplicado')")
            mat.click();page.locator('#inspector fieldset').wait_for()
            page.evaluate("""()=>{const original=window.fetch;window.fetch=async(u,o)=>{if(typeof o.body==='string'&&JSON.parse(o.body).op==='materialSave')await new Promise(r=>window.__releaseMaterialSave=r);return original(u,o);};window.__restoreMaterialSave=()=>window.fetch=original;}""")
            page.locator('#inspector fieldset label').filter(has_text='metallic').locator('input').fill('.37');page.locator('#inspector fieldset label').filter(has_text='metallic').locator('input').press('Tab');page.wait_for_function("typeof window.__releaseMaterialSave==='function'");assert page.locator('#savingIndicator').is_visible()
            page.evaluate('()=>window.__releaseMaterialSave()');page.wait_for_function("!document.querySelector('#inspector fieldset').disabled && document.querySelector('#status').textContent.includes('Material guardado')");page.evaluate('()=>window.__restoreMaterialSave()')
            assert abs(json.loads(next((project/'assets/nested/material-emissive').glob('material_0*.mat')).read_text())['metallic']-.37)<1e-5
            page.locator('#savingIndicator').wait_for(state='hidden');saved=json.loads((project/'scenes/Main.json').read_text());matdoc=json.loads(next((project/'assets/nested/material-emissive').glob('material_0*.mat')).read_text());material_entry=next(a for a in saved['assets'] if a['path'].startswith('nested/material-emissive/material_0'));assert material_entry['document']=={k:v for k,v in matdoc.items() if k!='gltf'};assert matdoc['guid']==original_mat['guid'] and matdoc['gltf']==original_mat['gltf'];assert set(matdoc.get('maps',{}).values())<=set(a['id'] for a in saved['assets']);assert not any(a['path']=='pending.txt' for a in saved['assets']);print('Material save: scene manifest synchronized without manual save',flush=True)
            assert page.evaluate("()=>{const a=[...__testEngine.world.actants.values()].filter(e=>e.active&&e.getComponent('render')?.material?.data?.[4]===.37);return a.length>=2&&a.every(e=>e.getComponent('render').material===a[0].getComponent('render').material)}")
            texture.click();newpng=bigpng(2,2)
            texture.click(button='right')
            with page.expect_file_chooser() as chooser:page.locator('#actantContextMenu button').filter(has_text='Reemplazar textura').click()
            chooser.value.set_files({'name':'new.png','mimeType':'image/png','buffer':newpng});page.wait_for_function("document.querySelector('#status').textContent.includes('Textura actualizada')")
            assert next((project/'assets/nested/material-emissive').glob('texture_0*.png')).read_bytes()==newpng
            page.wait_for_function("[...document.querySelectorAll('#assets .asset-item')].find(el=>el.textContent.includes('texture_0'))?.querySelector('canvas')?.getContext('2d').getImageData(0,0,1,1).data[0]===32");assert texture.locator('.asset-linked').count()==1
            page.locator('#inspector canvas.asset-preview').wait_for();assert page.locator('#inspector canvas.asset-preview').evaluate("el=>el.getContext('2d').getImageData(0,0,1,1).data[0]===32")
            print('Linked model DOM: two active instances share edited .mat; texture replacement preserved disk path and changed real decoded pixels; linked badges visible',flush=True)
            # Real scene transition must evict previous scene resources without changing disk assets.
            counts=page.evaluate("()=>({meshes:__testEngine.renderer.meshes.size,materials:__testEngine.renderer.materials.size,skins:__testEngine.renderer.skinning.assets.size,textures:__testEngine.renderer.textureManager.report().residentBytes})")
            residency=[];page.on('console',lambda msg:residency.append(json.loads(msg.text.removeprefix('Editor scene resources JSON '))) if msg.text.startswith('Editor scene resources JSON ') else None)
            main_pose=page.evaluate(pose_js)
            page.evaluate("window.prompt=()=> 'Empty'");page.locator('[data-tree-tab=scenes]').click();page.locator('#addScene').click()
            page.wait_for_function("localStorage.getItem('xeProjectScene')==='Empty.json'")
            assert json.loads((project/'scenes/Empty.json').read_text())['root']!=json.loads((project/'scenes/Main.json').read_text())['root'];assert residency[-1]['after']==0 and residency[-1]['released']>0,residency
            assert page.evaluate(pose_js)==default_pose
            empty=page.evaluate("()=>({meshes:__testEngine.renderer.meshes.size,materials:__testEngine.renderer.materials.size,skins:__testEngine.renderer.skinning.assets.size,textures:__testEngine.renderer.textureManager.report().residentBytes})")
            assert empty=={'meshes':2,'materials':1,'skins':0,'textures':0},empty
            # A second scene can have an independent view without changing the first.
            page.locator('#sceneCanvas').evaluate("c=>c.dispatchEvent(new WheelEvent('wheel',{deltaY:-30,cancelable:true}))")
            page.wait_for_timeout(400);page.locator('#savingIndicator').wait_for(state='hidden');empty_pose=page.evaluate(pose_js)
            assert empty_pose!=default_pose and json.loads((project/'scenes/Empty.json').read_text())['editorViewport']==empty_pose
            # No camera in the empty scene: Play must leave editing intact.
            page.locator('#gamePlay').click();page.wait_for_function("document.querySelector('#status').textContent.includes('necesita una cámara')")
            assert page.evaluate("()=>__testEngine.running&&document.querySelector('#viewport').dataset.game==='editing'")
            # Both project properties autosave without changing the currently edited scene.
            page.locator('#sceneList [data-project-node]').click();startup=page.locator('#inspector [data-project-setting=startScene]');startup.select_option('Empty.json');page.locator('#savingIndicator').wait_for(state='hidden')
            assert json.loads((project/'Test.xac').read_text())['startScene']=='Empty.json';assert page.evaluate("localStorage.getItem('xeProjectScene')")=='Empty.json'
            startup.select_option('Main.json');page.locator('#savingIndicator').wait_for(state='hidden');assert json.loads((project/'Test.xac').read_text())['startScene']=='Main.json'
            page.locator('#sceneList button').filter(has_text='Main.json').dblclick()
            try:page.wait_for_function("localStorage.getItem('xeProjectScene')==='Main.json'")
            except Exception:
                print('Scene open diagnostic',page.evaluate("()=>({status:document.querySelector('#status').textContent,game:document.querySelector('#viewport').dataset.game,storage:__storageSnapshot(),rows:[...document.querySelectorAll('#sceneList button')].map(b=>b.textContent),saving:!document.querySelector('#savingIndicator').hidden})"),errors,flush=True);raise
            assert page.evaluate(pose_js)==main_pose
            assert json.loads((project/'scenes/Empty.json').read_text())['editorViewport']==empty_pose
            assert page.evaluate("()=>__testEngine.renderer.skinning.assets.size") == counts['skins']
            assert page.evaluate("()=>__testEngine.renderer.textureManager.report().residentBytes") == counts['textures']
            page.locator('[data-tree-tab=hierarchy]').click();print('Scene resource eviction JSON '+json.dumps({'before':counts,'empty':empty,'reports':residency}),flush=True)
            print('Inspector layout JSON '+json.dumps(layouts),flush=True);print('GLB package DOM: nested destination, animation descriptor inspector, extracted PNG preview and editable PBR material passed',flush=True)
            print('Original GLB/material workflow + PNG decode, sRGB/linear, persisted map IDs, rename/reopen, release 40 -> 0 logical bytes; GPU allocations simulated; page errors:',errors,flush=True);assert not errors
            # Recreate the page with stored values; then exercise a missing key.
            page=restart(page)
            try:page.wait_for_function("document.querySelector('#projectLabel').textContent==='Test' && !document.querySelector('main').inert")
            except Exception:
                print('Restart diagnostic',page.evaluate("()=>({status:document.querySelector('#status').textContent,dialog:document.querySelector('#projectDialog').open,error:document.querySelector('#projectDialog .dialog-error').textContent,storage:__storageSnapshot(),label:document.querySelector('#projectLabel').textContent})"),errors,flush=True);raise
            assert not page.locator('#projectDialog').is_visible()
            assert page.evaluate("Object.keys(__storageSnapshot()).every(k=>k.startsWith('xe'))")
            page.evaluate("localStorage.removeItem('xeProjectName')");page=restart(page)
            page.locator('#projectDialog').wait_for(state='visible');assert page.locator('main').evaluate('el=>el.inert');page.locator('#projectOpenMode').click();page.locator('#projectForm [name=path]').fill(str(project));page.locator('#projectConfirm').click();page.locator('#projectDialog').wait_for(state='hidden')
            with page.expect_file_chooser() as chooser:page.locator('#importAssets').click()
            chooser.value.set_files({'name':'reopened.txt','mimeType':'text/plain','buffer':b'reopened'})
            page.locator('#assets .asset-item').filter(has_text='reopened.txt').wait_for();assert (project/'assets/reopened.txt').read_bytes()==b'reopened';assert not errors
            print('Restart with stored values restored project automatically; missing key blocked editor; reopened existing project and imported; no page errors',flush=True)
            # A real browser File exceeding the former 16 MiB gate: preserve the original GLB.
            original=(root/'editor/audits/assets/lod-sample.glb').read_bytes();json_len=struct.unpack_from('<I',original,12)[0];bin_at=20+json_len;bin_len=struct.unpack_from('<I',original,bin_at)[0];assert bin_at+8+bin_len==len(original)
            doc=json.loads(original[20:bin_at]);binary=original[bin_at+8:]+bytes(17*1024*1024);doc['buffers'][0]['byteLength']=len(binary)
            text=json.dumps(doc,separators=(',',':')).encode();text+=b' '*((-len(text))%4)
            large=struct.pack('<5I',0x46546c67,2,28+len(text)+len(binary),len(text),0x4e4f534a)+text+struct.pack('<2I',len(binary),0x004e4942)+binary
            big_glb=Path(tmp)/'large.glb';big_glb.write_bytes(large)
            with page.expect_file_chooser() as chooser:page.locator('#importAssets').click()
            chooser.value.set_files(str(big_glb));page.locator('#assets .asset-item').filter(has_text='large').wait_for(timeout=60000)
            assert (project/'assets/large/large.glb').read_bytes()==large;assert not errors;print('Browser File >16 MiB imported byte-for-byte through binary HTTP bridge',flush=True)
            # Audio: real WAV, native Web Audio, metadata-only on open, scene manifest and stop.
            page.evaluate("window.prompt=()=> 'Audio'");page.locator('[data-tree-tab=scenes]').click();page.locator('#addScene').click();page.wait_for_function("localStorage.getItem('xeProjectScene')==='Audio.json'");page.locator('[data-tree-tab=hierarchy]').click()
            samples=bytes(16000);wav=b'RIFF'+struct.pack('<I',36+len(samples))+b'WAVEfmt '+struct.pack('<IHHIIHH',16,1,1,8000,16000,2,16)+b'data'+struct.pack('<I',len(samples))+samples
            with page.expect_file_chooser() as chooser:page.locator('#importAssets').click()
            chooser.value.set_files({'name':'sound.wav','mimeType':'audio/wav','buffer':wav});page.locator('#assets .asset-item').filter(has_text='sound.wav').wait_for()
            page.locator('#tree .tree-label').filter(has_text='Audio').first.click()
            add=page.locator('#inspector section[data-section="Añadir componente"]');add.locator('select').select_option('audioSource');add.locator('button:not([data-paste-component])').click()
            page.locator('#inspector button[data-audio-id]').click();page.locator('#materialDialog').wait_for(state='visible');page.locator('#materialFilter').fill('sound.wav');page.locator('#materialChoices button').click();page.locator('#applyMaterial').click();page.locator('#materialDialog').wait_for(state='hidden');page.locator('#savingIndicator').wait_for(state='hidden')
            id=page.locator('#inspector button[data-audio-id]').get_attribute('data-audio-id');saved=json.loads((project/'scenes/Audio.json').read_text());assert saved['entities'][saved['root']]['components']['audioSource']['clip']==id and saved['assets']==[{'id':id,'path':'sound.wav'}]
            assert page.evaluate('()=>__testEngine.audio.context===null');page.locator('#inspector button').filter(has_text='Reproducir audio').click();page.wait_for_function('()=>__testEngine.audio.active.size===1');assert page.evaluate('()=>{const audio=__testEngine.audio,b=[...audio.active.values()][0].source.buffer;return b.length>0&&audio.activePCMBytes===b.length*b.numberOfChannels*4;}');page.locator('#inspector button').filter(has_text='Detener audio').click();page.wait_for_function('()=>__testEngine.audio.active.size===0&&__testEngine.audio.activePCMBytes===0')
            page=restart(page);page.locator('#inspector button[data-audio-id]').wait_for();assert page.locator('#inspector button[data-audio-id]').get_attribute('data-audio-id')==id;assert page.evaluate('()=>__testEngine.audio.context===null');assert not errors
            print('Audio DOM: real WAV import, lazy native decoding/play/stop, GUID reference and scene manifest, reopen without AudioContext passed',flush=True)
            # Script asset contents are never run by import/open. The test registers a trusted class explicitly.
            page.locator('#primitiveMenu').click();page.locator('#create-camera').click();page.locator('#savingIndicator').wait_for(state='hidden')
            with page.expect_file_chooser() as chooser:page.locator('#importAssets').click()
            chooser.value.set_files({'name':'Movement.js','mimeType':'text/javascript','buffer':b'globalThis.__assetExecuted=true; throw Error("unexpected asset execution")'});page.locator('#assets .asset-item').filter(has_text='Movement.js').wait_for()
            page.locator('#tree .tree-label').filter(has_text='Audio').first.click()
            panel=page.locator('#inspector section[data-section="Añadir componente"]')

            panel.locator('select').select_option('script');panel.locator('button').click();page.locator('#savingIndicator').wait_for(state='hidden')
            page.locator('#inspector button[data-script-id]').click();page.locator('#materialDialog').wait_for(state='visible');page.locator('#materialFilter').fill('Movement.js');page.locator('#materialChoices button').click();page.locator('#applyMaterial').click();page.locator('#materialDialog').wait_for(state='hidden');page.locator('#savingIndicator').wait_for(state='hidden')
            script_id=page.locator('#inspector button[data-script-id]').get_attribute('data-script-id');script_path=project/'scenes/Audio.json';saved=json.loads(script_path.read_text());root_id=saved['root'];assert saved['entities'][root_id]['components']['script']=={'enabled':True,'asset':script_id};assert {'id':script_id,'path':'Movement.js'} in saved['assets']
            page.locator('#hierarchyFilter').click();opts=page.locator('#hierarchySearchOptions')
            for field in ['name','tags','guid']:opts.locator(f'[data-search-field={field}]').uncheck()
            opts.locator('[data-search-field=script]').check();page.locator('#filter').fill('movement.js');page.wait_for_function("document.querySelectorAll('#tree .tree-row').length===1")
            page.locator('#filter').fill('missing.js');assert page.locator('#tree .tree-row').count()==0
            move_script="async data=>{const r=await fetch('/__editor/project',{method:'POST',headers:{'Content-Type':'application/json','X-WebGPU-Editor':'1'},body:JSON.stringify({op:'assetMove',data})});if(!r.ok)throw Error(await r.text());}"
            page.evaluate(move_script,{'project':str(project),'id':script_id,'folder':'','name':'RenamedMovement.js'});page.locator('#refreshAssets').click();page.locator('#filter').fill('renamedmovement.js');page.wait_for_function("document.querySelectorAll('#tree .tree-row').length===1")
            page.evaluate(move_script,{'project':str(project),'id':script_id,'folder':'','name':'Movement.js'});page.locator('#refreshAssets').click();page.locator('#filter').fill('renamedmovement.js');page.wait_for_function("document.querySelectorAll('#tree .tree-row').length===0")
            page.locator('#hierarchyFilter').click();opts.locator('[data-search-field=script]').uncheck()
            for field in ['name','tags','guid']:opts.locator(f'[data-search-field={field}]').check()
            page.locator('#filter').fill('');page.locator('#hierarchyFilter').click();assert page.evaluate('()=>!window.__assetExecuted')
            print('Hierarchy script filter: authored script asset path, no script execution',flush=True)

            page.locator('#menubar summary').nth(1).click();page.locator('#undo').click();page.locator('#savingIndicator').wait_for(state='hidden');assert json.loads(script_path.read_text())['entities'][root_id]['components']['script']['asset']==''
            page.locator('#menubar summary').nth(1).click();page.locator('#redo').click();page.locator('#savingIndicator').wait_for(state='hidden');assert json.loads(script_path.read_text())['entities'][root_id]['components']['script']['asset']==script_id
            page=restart(page);page.locator('#inspector button[data-script-id]').wait_for();assert page.locator('#inspector button[data-script-id]').get_attribute('data-script-id')==script_id
            authored=script_path.read_bytes();assert page.evaluate('()=>!window.__assetExecuted&&__testEngine.scripts.records.size===0')
            # A bound entry without a default export is now rejected before preview publication.
            page.locator('#gamePlay').click();page.wait_for_function("document.querySelector('#status').textContent.includes('Script export preflight')")
            assert page.locator('#gamePreviewFrame').count()==0 and page.evaluate('()=>__testEngine.running&&!window.__assetExecuted')
            assert script_path.read_bytes()==authored
            # The top-level throw is intentional: preflight must link but never evaluate.
            (project/'assets/Movement.js').write_text('globalThis.__assetExecuted=true; throw Error("unexpected asset execution"); export default class Movement {}')
            page.locator('#gamePlay').click();frame=page.locator('#gamePreviewFrame');frame.wait_for()
            assert page.evaluate('()=>!window.__assetExecuted&&__testEngine.scripts.records.size===0&&!__testEngine.running')
            with urllib.request.urlopen(urljoin(frame.get_attribute('src'),'game.json'),timeout=10) as response: manifest=json.load(response)
            assert script_id in manifest['scripts'] and 'execution' not in manifest['settings']
            page.locator('#gameStop').click();frame.wait_for(state='detached');page.wait_for_function('__testEngine.running')
            assert page.evaluate('()=>!window.__assetExecuted&&__testEngine.scripts.records.size===0');assert script_path.read_bytes()==authored;assert not errors
            print('Script DOM: asset never executed in editor, picker, manifest, Undo/Redo, reopen and isolated Play',flush=True)
            # Persistent independent prefab template, real binary HTTP and codec.
            page.locator('#primitiveMenu').click();page.locator('#actantContextMenu').get_by_role('menuitem',name='3D',exact=True).hover();page.locator('#create-box').click();page.locator('#savingIndicator').wait_for(state='hidden')
            original_guid=page.locator('#tree .tree-row.selected').get_attribute('data-guid');before_prefab=script_path.read_bytes()
            page.evaluate("window.prompt=()=> 'Reusable cube'");page.locator('#menubar summary').nth(1).click();page.locator('#savePrefab').click()
            prefab=page.locator('#assets .asset-item').filter(has_text='Reusable cube.prefab.json');prefab.wait_for();assert (project/'assets/Reusable cube.prefab.json').exists();assert script_path.read_bytes()==before_prefab
            prefab.click();page.locator('#inspector button').filter(has_text='Añadir a escena').click();page.locator('#savingIndicator').wait_for(state='hidden')
            first=page.locator('#tree .tree-row.selected').get_attribute('data-guid');assert first!=original_guid
            prefab.click();page.locator('#inspector button').filter(has_text='Añadir a escena').click();page.locator('#savingIndicator').wait_for(state='hidden')
            second=page.locator('#tree .tree-row.selected').get_attribute('data-guid');assert second not in [first,original_guid]
            assert page.evaluate("ids=>ids.map(id=>__testEngine.world.guids.get(id).getComponent('render').mesh).every((m,i,a)=>m===a[0])",[original_guid,first,second])
            saved=json.loads(script_path.read_text());assert first in saved['entities'] and second in saved['entities'] and not any(a['path'].endswith('.prefab.json') for a in saved['assets'])
            page.locator('#menubar summary').nth(1).click();page.locator('#undo').click();page.locator('#savingIndicator').wait_for(state='hidden');assert second not in json.loads(script_path.read_text())['entities']
            page.locator('#menubar summary').nth(1).click();page.locator('#redo').click();page.locator('#savingIndicator').wait_for(state='hidden');assert second in json.loads(script_path.read_text())['entities']
            page=restart(page);page.wait_for_function('id=>window.__testEngine?.world.guids.has(id)',arg=second);assert not errors
            print('Prefab DOM: save binary template, two independent placements, shared mesh, fresh GUIDs, undo/redo, reopen',flush=True)
            check_prefab_update()
            page.locator('#menubar summary').nth(0).click();page.locator('#gameInterface').click();page.locator('#gameInterfaceDialog').wait_for(state='visible')
            page.locator('#hudAdd').click();page.locator('#hudFields input').first.fill('Crystal Run');page.locator('#hudRefresh').click();page.locator('#hudPreview .xe-hud-widget').get_by_text('Crystal Run').wait_for()
            page.locator('#gameInterfaceDialog details summary').click();page.locator('#touchFields input').first.fill('0.4');page.locator('#hudSave').click();page.locator('#gameInterfaceDialog').wait_for(state='hidden')
            manifest=json.loads(next(project.glob('*.xac')).read_text());assert manifest['hud'][0]['text']=='Crystal Run' and manifest['touchLayout']['moveEnd']==.4
            page.locator('#menubar summary').nth(0).click();page.locator('#gameInterface').click();page.locator('#hudPreview .xe-hud-widget').get_by_text('Crystal Run').wait_for();page.locator('#hudCancel').click()
            page.locator('#menubar summary').nth(0).click();page.locator('#sceneBackups').click();page.locator('#backupDialog').wait_for(state='visible');page.locator('#createBackup').click();page.wait_for_function("document.querySelector('#backupForm [name=backup]').options.length>0");page.locator('#backupCancel').click()
            assert list((project/'backups').glob('*.json'))
            page.locator('#menubar summary').nth(0).click();page.locator('#exportGame').click();page.locator('#exportDialog').wait_for(state='visible');page.locator('#exportCancel').click()
            print('Game authoring DOM: HUD preview, saved layout, reopen, scene backup, export dialog',flush=True)
            page.locator('.workspaces [data-layer=settings]').click();page.locator('#settings').wait_for(state='visible')
            page.evaluate("()=>{__testEngine.stop();__testEngine.deviceLoss=Error('Injected device lost');__testEngine.onError(__testEngine.deviceLoss);}")
            page.locator('#deviceLossDialog').wait_for(state='visible');assert 'Injected device lost' in page.locator('#deviceLossDialog .dialog-error').inner_text()
            page.locator('#retryRecoverySave').click();page.wait_for_function("document.querySelector('#status').textContent.startsWith('Guardado')");page.locator('#savingIndicator').wait_for(state='hidden')
            assert not errors;print('Device-loss DOM: simulated terminal loss, controlled modal, authoring save retry',flush=True)
            browser.close()
    finally:
        server.terminate();server.wait(timeout=5)
