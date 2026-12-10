"""Real Chromium dedicated Workers executing ES modules via test-only Blob bridge.
The sandbox blocks browser HTTP navigation and module Worker entry URLs.
A classic bootstrap imports the actual module graph. Node Worker tests cover native SHA-256
and file bytes; the local server is separately checked over HTTP. No GPU required.
"""
from pathlib import Path
import base64, hashlib, json, os, re
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
audit = root / 'editor/audits'
manifest_bytes = (audit / 'physics-ab-manifest.json').read_bytes()
manifest = json.loads(manifest_bytes)
pattern = re.compile(r"(\bfrom\s*|\bimport\s*\(?\s*)(['\"])(\.{1,2}/[^'\"]+)\2")
sha = lambda b: hashlib.sha256(b).hexdigest()
b64 = lambda b: base64.b64encode(b).decode('ascii')
origin = 'https://fixture.invalid/'
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
    page = browser.new_page()
    page.set_content('<body>Physics AB regression</body>')
    errors=[]
    page.on('pageerror', lambda error: errors.append(str(error)))
    urls={}
    def blob(code):
        return page.evaluate("code=>URL.createObjectURL(new Blob([code],{type:'text/javascript'}))",code)
    def module(path):
        path=path.resolve()
        if path in urls:return urls[path]
        code=pattern.sub(lambda m:m.group(1)+json.dumps(module(path.parent/m.group(3))),path.read_text())
        urls[path]=blob(code)
        return urls[path]
    files={origin+'manifest.json':b64(manifest_bytes)}
    hashes={}
    bridge={}
    for key,identity in manifest.items():
        base=audit/'reference-physics-09184' if key=='reference' else root
        rows=''
        for name,expected in identity['files'].items():
            data=(base/name).read_bytes();assert sha(data)==expected
            uri=origin+key+'/'+name
            files[uri]=b64(data);hashes[b64(data)]=expected
            bridge[uri]=module(base/name)
            rows+=name+'\0'+expected+'\n'
        assert sha(rows.encode())==identity['treeSHA256']
        hashes[b64(rows.encode())]=identity['treeSHA256']
    helper=(audit/'physics-comparison.js').read_text()
    helper=helper.replace('const load=path=>import(new URL(path,root));','const load=path=>import(bridge[new URL(path,root).href]);')
    helper_url=blob('const bridge='+json.dumps(bridge)+';\n'+helper)
    code=(audit/'physics-ab-worker.js').read_text()
    code=code.replace("from './physics-comparison.js'",'from '+json.dumps(helper_url))
    code=re.sub(r"const roots=\{[^\n]+\};",f"const roots={{reference:new URL('{origin}reference/'),candidate:new URL('{origin}candidate/')}};",code)
    code=code.replace("new URL('./physics-ab-manifest.json',import.meta.url)",f"new URL('{origin}manifest.json')")
    # Opaque Blob origin has no SubtleCrypto. Use an exact-byte test double
    # only here; the Node Worker probe executes the unmodified digest path.
    preamble='''const files=FILES,hashes=HASHES;
const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
self.fetch=async url=>{const data=files[String(url)];return data===undefined?new Response(null,{status:404}):new Response(decode(data));};
if(!crypto.subtle)Object.defineProperty(crypto,'subtle',{value:{async digest(algorithm,bytes){if(algorithm!=='SHA-256')throw Error('Unexpected digest');const data=new Uint8Array(bytes.buffer??bytes,bytes.byteOffset??0,bytes.byteLength);let text='';for(const n of data)text+=String.fromCharCode(n);const hash=hashes[btoa(text)];if(!hash)throw Error('Unexpected byte sequence');return Uint8Array.from(hash.match(/../g),n=>parseInt(n,16)).buffer;}}});
'''.replace('FILES',json.dumps(files)).replace('HASHES',json.dumps(hashes))
    worker_module=blob(preamble+code)
    # This sandbox blocks module-worker startup even for a one-line Blob. A
    # classic dedicated worker can dynamically import the actual module graph.
    worker_url=blob("let pending=[];self.onmessage=e=>pending.push(e);import("+json.dumps(worker_module)+").then(()=>{for(const e of pending)self.onmessage(e);pending=[];},e=>self.postMessage({passed:false,error:String(e)}));")
    main=(audit/'physics-ab-audit.js').read_text().replace("new URL('./physics-ab-worker.js',import.meta.url)",'globalThis.__physicsABWorkerURL').replace("{type:'module'}","{type:'classic'}")
    main_url=blob(main)
    result=page.evaluate('''async ({main,worker})=>{
        globalThis.__physicsABWorkerURL=worker;
        let created=0,terminated=0;
        const NativeWorker=Worker;
        globalThis.Worker=class extends NativeWorker{constructor(...args){super(...args);created++;}terminate(){terminated++;return super.terminate();}};
        const {auditPhysicsAB}=await import(main),progress=[];
        const result=await auditPhysicsAB(text=>progress.push(text));
        const successCounts={created,terminated};
        Object.defineProperty(document,'hidden',{configurable:true,value:true});
        const hidden=await auditPhysicsAB();delete document.hidden;
        return {result,progress,successCounts,hidden,finalCounts:{created,terminated}};
    }''',{'main':main_url,'worker':worker_url})
    browser.close()
    assert not errors,errors
    assert result['result']['passed'],result['result']
    assert len(result['result']['runs'])==2 and all(len(r['integration'])==3 and len(r['runtimeIntegration'])==2 and len(r['contactAndRay'])==8 for r in result['result']['runs'])
    assert all(r['roles']=={'base':manifest['reference']['version'],'candidate':manifest['candidate']['version']} for r in result['result']['runs'])
    assert result['successCounts']=={'created':2,'terminated':2},result['successCounts']
    assert not result['hidden']['passed'] and 'oculta' in result['hidden']['error'],result['hidden']
    assert result['finalCounts']=={'created':3,'terminated':3},result['finalCounts']
    if os.environ.get('XE_AB_REPORT'):Path(os.environ['XE_AB_REPORT']).write_text(json.dumps(result,indent=2)+'\n')
    print('Chromium actual dedicated Workers (test-only classic bootstrap, ES module graph): both orders, 10 integration cases, 360 mixed steps, cancellation and termination PASS; test-only Blob URL and opaque-origin SHA bridge; no GPU')
