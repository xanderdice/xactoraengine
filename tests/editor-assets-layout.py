"""Real Chromium layout and lazy thumbnail scheduling (controlled preview source).
Run: python tests/editor-assets-layout.py. The full editor-dom.py exercises real PNG decoding and HTTP.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import base64, json, os, re
root = Path(__file__).resolve().parents[1]
modules = {}
def module(file):
    file = file.resolve(); key = '@project/' + file.relative_to(root).as_posix()
    if key in modules: return key
    modules[key] = ''
    code = re.sub(r"(\bfrom\s*|\bimport\s*)(['\"])(\.{1,2}/[^'\"]+)\2", lambda m: m.group(1)+json.dumps(module(file.parent/m.group(3))), file.read_text())
    modules[key] = 'data:text/javascript;base64,'+base64.b64encode(code.encode()).decode()
    return key
entry = module(root/'editor/assets.js')
html = '''<section id="assetPanel" class="panel" style="width:550px;height:220px"><div class="panel-head asset-tools"><input id="assetSearch"><nav id="assetPath"></nav><span id="assetCount"></span><button data-asset-view="grid">Icons</button><button data-asset-view="detail">Detail</button></div><div id="assets" class="panel-body asset-grid"></div></section>'''
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'), headless=True, args=['--no-sandbox'])
    page = browser.new_page(viewport={'width':1200,'height':800}); errors=[]; page.on('pageerror', lambda e:errors.append(str(e)))
    page.set_content('<style>'+ (root/'editor/style.css').read_text()+((root/'editor/switch.css').read_text() if (root/'editor/switch.css').exists() else '')+'</style><script type="importmap">'+json.dumps({'imports':modules})+'</script>'+html)
    page.evaluate('''async entry=>{const {AssetBrowser}=await import(entry);window.calls=[];window.active=0;window.peak=0;const preview=async id=>{calls.push(id);peak=Math.max(peak,++active);await new Promise(r=>requestAnimationFrame(r));active--;const canvas=document.createElement('canvas');canvas.width=64;canvas.height=32;return {canvas};};window.ab=new AssetBrowser(document.querySelector('#assetPanel'),new Map(),{},id=>ab.select(id),preview);const items=Array.from({length:80},(_,i)=>({id:'long-file-name-'.repeat(6)+i+'.png',assetId:'asset-'+i,kind:'Textura',icon:'image',bytes:123456,linked:i===0}));await ab.setDisk(async()=>items,()=>{});}''', entry)
    panel=page.locator('#assetPanel'); listing=page.locator('#assets'); metrics=[]
    # A normal remount resets mounted preview tracking once, not both before and during VirtualRows.set.
    resets=page.evaluate("""()=>{const observer=ab.observer,disconnect=observer.disconnect.bind(observer);let calls=0;observer.disconnect=()=>{calls++;disconnect();};try{ab.list.scrollTop=0;ab.render();return calls;}finally{observer.disconnect=disconnect;}}""")
    assert resets==1,resets
    print('Asset row observer resets per render: '+str(resets),flush=True)
    for width,height in [(550,220),(320,180),(200,140),(120,110),(550,400)]:
        panel.evaluate('(el,a)=>{el.style.width=a[0]+"px";el.style.height=a[1]+"px"}',[width,height])
        page.wait_for_timeout(60) # ResizeObserver + animation frame
        result=page.evaluate('''()=>{const e=document.querySelector('#assets'),r=[...e.querySelectorAll('.asset-item')].map(el=>{const a=el.getBoundingClientRect(),b=el.querySelector('.asset-thumb').getBoundingClientRect(),c=el.querySelector('.asset-size').getBoundingClientRect();return {x:a.x,y:a.y,w:a.width,h:a.height,tw:b.width,th:b.height,inside:b.top>=a.top&&c.bottom<=a.bottom}});return {panel:[e.clientWidth,e.clientHeight],scroll:[e.scrollWidth,e.scrollHeight],rows:[...new Set(r.map(a=>a.y))].length,minHeight:Math.min(...r.map(a=>a.h)),maxHeight:Math.max(...r.map(a=>a.h)),thumb:[r[0].tw,r[0].th],contained:r.every(a=>a.inside),overlaps:r.some((a,i)=>r.slice(i+1).some(b=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y))}}''')
        assert result['contained'] and not result['overlaps'] and result['scroll'][0]==result['panel'][0] and result['scroll'][1]>result['panel'][1],result
        metrics.append(result)
    assert len({m['minHeight'] for m in metrics})==1 and len({tuple(m['thumb']) for m in metrics})==1,metrics
    page.wait_for_function('ab.previews.size>0 && !ab.previewRunning'); assert page.evaluate('calls.length')<80
    page.wait_for_function("document.querySelector('#assets canvas')!==null"); assert page.locator('.asset-linked').count()==1
    # Real pointer drag and keyboard resizing, shared widths for header and rows.
    page.locator('[data-asset-view=detail]').click(); first=page.locator('.asset-column-resize').first; box=first.bounding_box();before=page.locator('.asset-column').first.evaluate('e=>e.getBoundingClientRect().width')
    page.mouse.move(box['x']+box['width']/2,box['y']+box['height']/2);page.mouse.down();page.mouse.move(box['x']+box['width']/2+120,box['y']+box['height']/2,steps=8);page.mouse.up()
    after=page.locator('.asset-column').first.evaluate('e=>e.getBoundingClientRect().width');assert after==before+120,(before,after)
    first.press('ArrowRight');assert page.locator('.asset-column').first.evaluate('e=>e.getBoundingClientRect().width')==after+16
    assert page.evaluate('''()=>{const h=document.querySelector('.asset-columns'),row=document.querySelector('.asset-item');return getComputedStyle(h).gridTemplateColumns===getComputedStyle(row).gridTemplateColumns&&h.children[0].getBoundingClientRect().x===row.children[0].getBoundingClientRect().x&&document.querySelector('#assets').scrollWidth>document.querySelector('#assets').clientWidth}''')
    # Switch modes and retain column widths; horizontal scroll reset in icon mode.
    listing.evaluate('e=>e.scrollLeft=300');page.locator('[data-asset-view=grid]').click();assert listing.evaluate('e=>e.scrollLeft===0 && e.scrollWidth===e.clientWidth')
    page.locator('[data-asset-view=detail]').click();assert page.locator('.asset-column').first.evaluate('e=>e.getBoundingClientRect().width')==after+16
    page.locator('[data-asset-view=grid]').click();page.wait_for_function('!ab.previewRunning');
    # Scroll each row through viewport, ensure bounded retention, one decode at a time.
    for i in range(0,80,4):
        listing.evaluate('(e,i)=>e.scrollTop=i/80*e.scrollHeight',i);page.wait_for_timeout(80);page.wait_for_function('!ab.previewRunning')
    assert page.evaluate('peak')==1 and page.evaluate('ab.previews.size')<=64 and page.locator('canvas.asset-preview-thumb').count()<=64
    # Protect visible thumbnails against a flood of offscreen 3D results.
    pinned=page.evaluate("""()=>{const id=[...ab.visiblePreviews].find(id=>ab.previews.get(id));if(!id)return null;const source=ab.previews.get(id);for(let i=0;i<70;i++)ab.cache3D('offscreen-'+i,source);return {kept:ab.previews.has(id),size:ab.previews.size,visible:ab.visiblePreviews.size};}""")
    assert pinned and pinned['kept'] and pinned['size']==64,pinned
    # Exercise both invalidation modes with real canvases and verify identity preservation.
    selective=page.evaluate("""()=>{ab.invalidatePreviews();const source=document.createElement('canvas');source.width=source.height=64;const populate=()=>{for(let i=0;i<63;i++)ab.cache3D('3d-'+i,source);ab.cachePreview('raster',document.createElement('canvas'));};populate();ab.invalidate3D();const globalRemoved=64-ab.previews.size;ab.invalidatePreviews();populate();const retained=ab.previews.get('3d-62'),raster=ab.previews.get('raster');let notified;ab.onPreviewInvalidated=ids=>notified=ids;const changed=new Set(['3d-0','3d-1']);ab.invalidate3D(changed);return {globalRemoved,selectiveRemoved:64-ab.previews.size,retained:ab.previews.size,identity:ab.previews.get('3d-62')===retained&&ab.previews.get('raster')===raster,removed:!ab.previews.has('3d-0')&&!ab.previews.has('3d-1'),notified:notified===changed};}""")
    assert selective=={'globalRemoved':63,'selectiveRemoved':2,'retained':62,'identity':True,'removed':True,'notified':True},selective
    print('Selective thumbnail invalidation JSON '+json.dumps(selective),flush=True)
    # Refresh invalidates even when the ID stays the same; stale pending result cannot be retained.
    retained=page.evaluate('ab.previews.size');old=page.evaluate('ab.previewEpoch');page.evaluate('ab.refresh()');assert page.evaluate('ab.previewEpoch')>old
    print('Asset layout JSON '+json.dumps({'layout':metrics,'columnBefore':before,'columnAfterPointer':after,'columnAfterKeyboard':after+16,'peakConcurrent':page.evaluate('peak'),'retainedBeforeRefresh':retained,'visibleProtection':pinned,'pageErrors':errors}));assert not errors
    # Filtering reuses the actual catalogue kinds/icons and does not navigate or fetch.
    page.evaluate("()=>{ab.items.push({id:'Model.glb',kind:'glb',icon:'mesh',assetId:'model',bytes:100});ab.render();}")
    search=page.locator('#assetSearch');search.fill('tipo:glb model');assert listing.locator('.asset-item').count()==1 and 'Model.glb' in listing.inner_text()
    search.fill('type:image');assert listing.locator('.asset-item').count()>0 and 'Model.glb' not in listing.inner_text()
    search.fill('type:nonexistent');assert listing.locator('.asset-item').count()==0
    search.fill('');assert page.evaluate('ab.items.length')==81
    print('Asset filter: kind, icon, name and empty results passed',flush=True)
    browser.close()
