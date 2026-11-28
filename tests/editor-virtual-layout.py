"""Real Chromium stress / A-B, no GPU or data transport. Set XE_BASELINE_ROOT for prior source."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import base64,json,os,re
root=Path(os.environ.get('XE_BASELINE_ROOT',Path(__file__).resolve().parents[1])).resolve()
baseline='XE_BASELINE_ROOT' in os.environ
modules={}
def module(file):
    file=file.resolve();key='@project/'+file.relative_to(root).as_posix()
    if key in modules:return key
    modules[key]=''
    code=re.sub(r"(\bfrom\s*|\bimport\s*)(['\"])(\.{1,2}/[^'\"]+)\2",lambda m:m.group(1)+json.dumps(module(file.parent/m.group(3))),file.read_text())
    modules[key]='data:text/javascript;base64,'+base64.b64encode(code.encode()).decode();return key
entries=[module(root/p) for p in ['editor/hierarchy.js','src/core/world.js','editor/assets.js']]
html='''<section class="panel" style="width:280px;height:440px"><div id="tree" class="panel-body" role="tree"></div></section><section id="assetPanel" class="panel" style="width:640px;height:350px"><div class="panel-head asset-tools"><input id="assetSearch"><nav id="assetPath"></nav><span id="assetCount"></span><button data-asset-view="grid">Icons</button><button data-asset-view="detail">Detail</button></div><div id="assets" class="panel-body asset-grid"></div></section>'''
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox']);page=browser.new_page(viewport={'width':1200,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content('<style>'+ (root/'editor/style.css').read_text()+((root/'editor/switch.css').read_text() if (root/'editor/switch.css').exists() else '')+'</style><script type="importmap">'+json.dumps({'imports':modules})+'</script>'+html)
    result=page.evaluate('''async ([hierarchy,world,assets])=>{const {renderHierarchy,setHierarchyCollapsed}=await import(hierarchy),{World}=await import(world),{AssetBrowser}=await import(assets);const tree=document.querySelector('#tree'),w=new World(),root=w.createEntity('Root'),rows=[];for(let i=0;i<9999;i++)rows.push(w.createEntity('Actant '+String(i).padStart(5,'0'),false)),root.addChild(rows.at(-1));const options={filter:'',collapsed:new Set(),selected:root,select:e=>window.chosen=e,frame:()=>{},move:(e,parent,before)=>parent.addChild(e,before)};window.tree=tree;window.w=w;window.rootActant=root;window.rows=rows;window.options=options;window.draw=()=>renderHierarchy(tree,root,options);window.fold=collapse=>setHierarchyCollapsed(root,options.collapsed,collapse);const a=performance.now();const count=draw();const treeMs=performance.now()-a;window.ab=new AssetBrowser(document.querySelector('#assetPanel'),new Map(),{},id=>ab.select(id));const items=Array.from({length:10000},(_,i)=>({id:'Asset '+String(i).padStart(5,'0')+'.txt',assetId:'asset-'+i,kind:'File',icon:'file',bytes:128}));const b=performance.now();await ab.setDisk(async()=>items,()=>{});const assetMs=performance.now()-b;return {count,treeMs,assetMs};}''',entries)
    page.wait_for_timeout(80)
    def counts():return page.evaluate('''()=>({treeRows:tree.querySelectorAll('.tree-row').length,treeNodes:tree.querySelectorAll('*').length,assetRows:ab.list.querySelectorAll('.asset-item').length,assetNodes:ab.list.querySelectorAll('*').length,treeScroll:tree.scrollHeight,assetScroll:ab.list.scrollHeight})''')
    result['initial']=counts();result['samples']=[]
    for fraction in [0,.1,.25,.5,.75,.9,1]:
        page.evaluate('f=>{tree.scrollTop=f*tree.scrollHeight;ab.list.scrollTop=f*ab.list.scrollHeight}',fraction);page.wait_for_timeout(60);result['samples'].append(counts())
    assert result['count']==10000 and page.locator('#assetCount').inner_text()=='10000'
    if not baseline:
        assert max(s['treeRows'] for s in result['samples'])<100 and max(s['assetRows'] for s in result['samples'])<100,result
        last=page.locator('#tree .tree-row').filter(has_text='Actant 09998');assert last.count()==1;assert last.get_attribute('data-guid')==page.evaluate('rows.at(-1).guid');last.locator('.tree-label').click();assert page.evaluate('chosen===rows.at(-1)')
        item=page.locator('#assets .asset-item').filter(has_text='Asset 09999.txt');assert item.count()==1;item.click();assert page.evaluate('ab.selected')=='Asset 09999.txt'
        page.evaluate("()=>{options.filter=rows.at(-1).guid;draw()}");assert page.locator('#tree .tree-row').count()==2
        page.evaluate("()=>{options.filter='Actant 09998';draw()}");assert page.locator('#tree .tree-row').count()==2
        page.evaluate("()=>{options.filter='';fold(true);draw()}");assert page.locator('#tree .tree-row').count()==1
        page.evaluate("()=>{fold(false);options.selected=rows[5000];options.reveal=true;draw()}");page.wait_for_timeout(60);assert page.locator('#tree .tree-row.selected').get_attribute('data-guid')==page.evaluate('rows[5000].guid')
        page.locator('[data-asset-view=detail]').click();page.evaluate('()=>ab.list.scrollTop=ab.list.scrollHeight');page.wait_for_timeout(60);result['detail']=counts();assert result['detail']['assetRows']<100;assert page.locator('#assets .asset-item').filter(has_text='Asset 09999.txt').count()==1
        page.locator('#assetSearch').fill('Asset 00001.txt');page.wait_for_timeout(60);assert page.locator('#assets .asset-item').count()==1
        # Real pointer drag from a mounted row to another cluster after scrolling.
        page.evaluate("()=>{options.reveal=false;options.filter='';draw();tree.scrollTop=0}");page.wait_for_timeout(80)
        source=page.locator('#tree .tree-row').filter(has_text='Actant 00000');guid=source.get_attribute('data-guid');box=source.bounding_box()
        page.mouse.move(box['x']+box['width']/2,box['y']+box['height']/2);page.mouse.down();page.mouse.move(box['x']+box['width']/2+20,box['y']+box['height']/2,steps=5);page.wait_for_timeout(100)
        page.evaluate('()=>tree.scrollTop=tree.scrollHeight');page.wait_for_timeout(100)
        target=page.locator('#tree .tree-row').filter(has_text='Actant 09998');box=target.bounding_box();page.mouse.move(box['x']+box['width']/2,box['y']+box['height']/2,steps=10);page.mouse.up();page.wait_for_timeout(100)
        assert page.evaluate('(id)=>rows[0].parent===rows.at(-1)&&rows[0].guid===id',guid)
        result['crossClusterDrag']=True
        assert page.evaluate('w.guids.size===w.entities.size')
    result['pageErrors']=errors;assert not errors;print(json.dumps(result),flush=True);browser.close()
