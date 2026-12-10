"""Native Chromium raster bands under the existing test-only import-map bridge.
Actual OPFS and browser Worker GPU integration are covered by the physical lab.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json, os, re, base64

root=Path(__file__).resolve().parents[1]
modules={}
def module(file):
    file=file.resolve(); key='@project/'+file.relative_to(root).as_posix()
    if key in modules: return key
    modules[key]=''
    code=re.sub(r"(\bfrom\s*|\bimport\s*\(?\s*)(['\"])(\.{1,2}/[^'\"]+)\2",lambda m:m.group(1)+json.dumps(module(file.parent/m.group(3))),file.read_text())
    modules[key]='data:text/javascript;base64,'+base64.b64encode(code.encode()).decode()
    return key
for name in ('src/assets/glb.js','src/core/cooperative-work.js','src/gpu/resource-policy.js','editor/audits/native-mip-fixture.js'): module(root/name)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
    page=browser.new_page()
    page.set_content('<script type="importmap">'+json.dumps({'imports':modules})+'</script>')
    result=page.evaluate('''async()=>{
        const {loadRasterTexture,decodeGLBImage}=await import('@project/src/assets/glb.js');
        const {CooperativeWork}=await import('@project/src/core/cooperative-work.js');
        const {ResourcePolicy}=await import('@project/src/gpu/resource-policy.js');
        // Test-only import-map bridge has an opaque origin; exercise the
        // real native decoder, not a simulated Worker or OPFS.
        globalThis.Worker=undefined;
        const width=512,height=516,canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
        const pixels=new Uint8ClampedArray(width*height*4);for(let y=0;y<height;y++)for(let x=0;x<width;x++)pixels.set([x*13%256,y*19%256,(x+y*3)%256,(x+y)%17?255:73],(y*width+x)*4);
        canvas.getContext('2d').putImageData(new ImageData(pixels,width,height),0,0);
        const tests=[];
        const {nativeMipFixture}=await import('@project/editor/audits/native-mip-fixture.js');
        const exact=[];
        for(const normal of [false,true]){
            const {width:w,height:h,pixels,bytes}=nativeMipFixture(normal),actual=await decodeGLBImage(bytes,'image/png',{direct:true});
            if(actual.width!==w||actual.height!==h||actual.data.some((v,i)=>v!==pixels[i]))throw Error('Independent PNG decode differs');
            exact.push({normal,bytes:pixels.length,decoder:actual.decoder});
        }
        for(const mime of ['image/png','image/jpeg']){
            const blob=await new Promise(resolve=>canvas.toBlob(resolve,mime,.94)),bytes=new Uint8Array(await blob.arrayBuffer()),reference=await decodeGLBImage(bytes,mime,{direct:true});
            const renderer={resourcePolicy:new ResourcePolicy({bytes:0},4)},engine={renderer,clock:{fps:60}};
            let compared=0,bands=0,maxBand=0,abort=false,backing=null;
            renderer.textureManager={supportsNativeMips:()=>true,supportsBC7:()=>true,async compressedRasterAsync(w,h,data,type,decode,options,work){
                await decode.regions(data,type,{work,maxBytes:w*h*4},async(p,y,rows)=>{
                    if(abort){work.abort(Error('cancel regional reader'));work.check();}
                    if(p.byteLength!==w*rows*4||p.byteLength>262144)throw Error('Unexpected regional payload');
                    for(let i=0;i<p.length;i++)if(p[i]!==reference.data[y*w*4+i])throw Error('Pixel differs '+mime+' at '+(y*w*4+i));
                    if(backing&&backing!==p.buffer)throw Error('Scratch allocation changed');backing=p.buffer;compared+=p.length;bands++;maxBand=Math.max(maxBand,p.length);
                });return true;
            }};
            let work=new CooperativeWork(engine);await loadRasterTexture(renderer,bytes,mime,{},work);
            if(compared!==reference.data.length||bands!==Math.ceil(height/Math.floor(262144/(width*4)))||work.decodedReserved||work.inputReserved||renderer.assetJobs||renderer.assetTask)throw Error('Regional ownership or coverage');
            tests.push({mime,decoder:reference.decoder,comparedBytes:compared,bands,maxBand,workerJobs:work.texturePreparation.workerJobs});
            abort=true;backing=null;work=new CooperativeWork(engine);let rejected=false;try{await loadRasterTexture(renderer,bytes,mime,{},work);}catch(e){rejected=true;}
            if(!rejected||work.decodedReserved||work.inputReserved||renderer.assetJobs||renderer.assetTask)throw Error('Regional cancellation leaked');
        }
        const {readTextureBytes}=await import('@project/src/assets/texture-transfer.js');
        const expected=Uint8Array.from({length:1056768},(_,i)=>i%251);let rangeScratch=new Uint8Array(1048576),rangeReads=0;
        for(const [offset,length] of [[0,1048576],[1048576,8192],[123,4567]]){
            const actual=await readTextureBytes(new Blob([expected.subarray(offset,offset+length)]).stream(),rangeScratch,length);
            if(actual.buffer.byteLength!==1048576||actual.byteLength!==length)throw Error('Range scratch capacity');
            for(let i=0;i<length;i++)if(actual[i]!==expected[offset+i])throw Error('Range byte mismatch');
            rangeScratch=new Uint8Array(actual.buffer);rangeReads++;
        }
        return {passed:true,tests,exact,cancelled:true,rangeReads,scope:'native decoder and Blob stream, direct regional path; no WebGPU or OPFS'};
    }''')
    print(json.dumps(result))
    browser.close()
