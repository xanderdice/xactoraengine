"""Chromium CSS-only FUI regression; optional baseline via XE_BASELINE_ROOT.
Uses existing Playwright test tooling. No GPU, server or new dependencies.
"""
from pathlib import Path
import json
import os
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
markup = '''<header><details class="menu"><summary>File</summary><div class="dropdown"><button>Open</button></div></details></header>
<main><div id="viewport" data-game="editing"><section class="panel" id="panelactant"><div class="panel-head">Hierarchy</div><div class="panel-body"><div class="tree-row"><button class="tree-label">Cube</button></div></div></section><div></div><section class="panel"><div class="canvas-container"><canvas></canvas></div></section><div></div><section class="panel" id="panelatributes"><div class="panel-head">Inspector</div><div class="panel-body"><form id="inspector"><details class="component"><summary class="component-heading">render</summary><div class="component-body"><label>enabled<input id="toggle" type="checkbox"></label><label>mixed<input id="mixed" type="checkbox"></label><label>disabled<input id="disabled" type="checkbox" disabled></label><label>name<input id="name" value="Cube"></label><button id="blocked" disabled>Blocked</button></div></details></form></div></section></div></main><dialog id="modal"><button>OK</button></dialog>'''


def css(path):
    return '\n'.join((path / 'editor' / name).read_text() for name in ('style.css', 'switch.css'))


def geometry(page):
    return page.evaluate('''()=>Object.fromEntries(['#viewport','#panelactant','#panelatributes','canvas','.component','.component-heading','#toggle','#name'].map(selector=>{const r=document.querySelector(selector).getBoundingClientRect();return [selector,[r.x,r.y,r.width,r.height]]}))''')


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'), headless=True, args=['--no-sandbox'])
    page = browser.new_page(viewport={'width':1280,'height':800}, reduced_motion='no-preference')
    results = []
    for theme in ('ice','matrix','graphite'):
        page.set_content(f'<style>{css(root)}</style>'+markup)
        page.evaluate('(theme)=>document.documentElement.dataset.theme=theme',theme)
        page.locator('.component-heading').click()
        page.wait_for_timeout(200)
        initial = geometry(page)
        assert page.evaluate('document.getAnimations().length') == 0
        assert page.locator('#toggle').evaluate("e=>getComputedStyle(e,'::before').transitionDuration") == '0.1s'
        page.locator('#toggle').click()
        page.wait_for_timeout(200)
        assert page.locator('#toggle').is_checked()
        assert page.locator('#toggle').evaluate("e=>new DOMMatrix(getComputedStyle(e,'::before').transform).m41 > 0")
        page.locator('#mixed').evaluate('e=>e.indeterminate=true')
        page.wait_for_timeout(200)
        assert page.evaluate("""()=>{const x=id=>new DOMMatrix(getComputedStyle(document.querySelector(id),'::before').transform).m41;return Math.abs(x('#mixed')-x('#toggle')/2)<.01 && x('#disabled')===0}""")
        assert geometry(page)==initial, (theme,initial,geometry(page))
        assert page.locator('#blocked').evaluate('e=>getComputedStyle(e).transitionDuration')=='0s'
        page.locator('#name').focus()
        assert page.locator('#name').evaluate('e=>getComputedStyle(e).outlineStyle')!='none'
        assert page.locator('canvas').evaluate('e=>getComputedStyle(e).animationName')=='none'
        page.locator('.menu > summary').click()
        assert page.locator('.dropdown').evaluate('e=>getComputedStyle(e).animationName')=='fui-reveal'
        page.wait_for_timeout(250)
        assert page.evaluate('document.getAnimations().length')==0
        page.locator('.menu > summary').click()
        page.locator('#modal').evaluate('e=>e.showModal()')
        assert page.locator('#modal').evaluate('e=>getComputedStyle(e).animationName')=='fui-reveal'
        page.wait_for_timeout(250)
        assert page.evaluate('document.getAnimations().length')==0
        page.keyboard.press('Escape')
        assert not page.locator('#modal').is_visible()
        page.emulate_media(reduced_motion='reduce')
        page.locator('.menu > summary').click()
        assert page.locator('.dropdown').evaluate('e=>getComputedStyle(e).animationName')=='none'
        assert page.locator('#toggle').evaluate("e=>getComputedStyle(e,'::before').transitionDuration")=='0s'
        page.locator('.menu > summary').click()
        page.emulate_media(reduced_motion='no-preference')
        row = {'theme':theme,'geometryStable':True,'idleAnimations':0,'reducedMotion':True}
        if os.environ.get('XE_BASELINE_ROOT'):
            page.set_content(f'<style>{css(Path(os.environ["XE_BASELINE_ROOT"]))}</style>'+markup)
            page.evaluate('(theme)=>document.documentElement.dataset.theme=theme',theme)
            page.locator('.component-heading').click()
            assert geometry(page)==initial, (theme,geometry(page),initial)
            row['baselineGeometryEqual']=True
        results.append(row)
    page.emulate_media(forced_colors='active')
    page.set_content(f'<style>{css(root)}</style>'+markup)
    page.locator('.component-heading').click()
    assert page.locator('#toggle').evaluate("e=>getComputedStyle(e).appearance")=='auto'
    print(json.dumps({'passed':True,'themes':results,'forcedColors':True}))
    browser.close()
