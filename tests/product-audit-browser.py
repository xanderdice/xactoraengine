"""Actual Unified Update DOM and handlers; simulated unavailable GPU and fixed service response."""
from pathlib import Path
import json, os, re
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
html=(root/'editor/audits/unified-update.html').read_text()
html=re.sub(r'<script\b[^>]*>.*?</script>','',html,flags=re.S)
code=(root/'editor/audits/unified-update-lab.js').read_text()
# Only the product-only branch is exercised. All unrelated module imports are
# omitted in this test harness; the actual service runs in product-audit.test.js.
code=re.sub(r'^import .*;\n','',code,flags=re.M)
code=code.replace("import.meta.url", "'https://fixture.invalid/editor/audits/unified-update-lab.js'")
fixture='''const resourcePlan=()=>({memoryHint:4});
const xactoraengine={create:async()=>{throw Error('test GPU unavailable');}};
let requests=0; const projectRequest=async op=>{if(op!=='productAudit')throw Error('unexpected operation');requests++;return requests===1?{passed:false,tests:2,successful:1,failed:1,failures:[{name:'failure oracle',file:'test.js',error:{message:'failure',stack:'full stack'}}]}:{passed:true,tests:2,successful:2,failed:0,failures:[]};};\n'''
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
    page=browser.new_page(accept_downloads=True)
    page.set_content(html)
    page.evaluate('(code)=>new Function("return (async()=>{"+code+"})()")()',fixture+code)
    page.locator('#runProductAudit').click()
    page.wait_for_function("!document.getElementById('downloadAuditReport').disabled")
    first=json.loads(page.locator('#result').text_content())
    assert first['mode']=='product-only' and not first['passed'] and first['product']['failures'][0]['error']['stack']=='full stack'
    assert 'checkpoint' not in first and 'failure oracle' in page.locator('#auditSummary').text_content()
    with page.expect_download() as info: page.locator('#downloadAuditReport').click()
    version=json.loads((root/'package.json').read_text())['version']
    assert first['version']==version and info.value.suggested_filename==f'xactora-unified-update-{version}-product.json'
    page.locator('#runProductAudit').click()
    page.wait_for_function("JSON.parse(document.getElementById('result').textContent).passed===true")
    assert page.locator('#runAllAudits').is_disabled()
    browser.close()
print('PASS product-only UI: unavailable GPU, failure context, download and repeat')
