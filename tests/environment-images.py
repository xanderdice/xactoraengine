"""Native browser raster decoding and CPU lighting; no GPU or editor dependency."""
from pathlib import Path
import base64,json,os,re
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
modules={}
def module(file):
    file=file.resolve();key='@project/'+file.relative_to(root).as_posix()
    if key in modules:return key
    modules[key]=''
    code=re.sub(r"(\bfrom\s*|\bimport\s*)(['\"])(\.{1,2}/[^'\"]+)\2",lambda m:m.group(1)+json.dumps(module(file.parent/m.group(3))),file.read_text())
    modules[key]='data:text/javascript;base64,'+base64.b64encode(code.encode()).decode();return key
entry=module(root/'src/renderer/environment.js')
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
    page=browser.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content('<script type="importmap">'+json.dumps({'imports':modules})+'</script>')
    result=page.evaluate('''async entry=>{
      const {prepareEnvironmentImages,cubeSampler,cubeDirection,bakeCube,diffuseSH,half}=await import(entry);
      const names=['right','left','up','down','front','back'],rgb=[128,96,160],linear=n=>{const x=n/255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;},expected=rgb.map(linear),canvas=document.createElement('canvas');
      async function image(mime,w,h,pixel){canvas.width=w;canvas.height=h;const d=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++)d.set([...pixel(x,y),255],(y*w+x)*4);canvas.getContext('2d').putImageData(new ImageData(d,w,h),0,0);const b=await new Promise(r=>canvas.toBlob(r,mime,1));if(b.type!==mime)throw Error('encode '+mime);return b;}
      const delta=(a,b)=>Math.max(...a.map((v,i)=>Math.abs(v-b[i]))),fromHalf=v=>{const e=(v>>10)&31;return e?2**(e-15)*(1+(v&1023)/1024):(v&1023)*2**-24;};
      const results=[];
      for(const mime of ['image/png','image/jpeg','image/webp']){const blob=await image(mime,8,4,()=>rgb),p=await prepareEnvironmentImages(()=>blob,4,{includeSky:false});const shError=delta(p.sh,diffuseSH(()=>expected));let max=0;for(const l of p.cube)for(const face of l.faces)for(let i=0;i<face.length;i+=4)max=Math.max(max,delta(Array.from(face.subarray(i,i+3),fromHalf),expected));if(shError>.06||max>.025)throw Error(mime+' mismatch '+shError+'/'+max);results.push({mime,shError,max});}
      const faces={},grids=[];for(let f=0;f<6;f++){const pixel=(x,y)=>[32+20*f+5*x+9*y,42+16*f+6*x+8*y,52+14*f+7*x+6*y];faces[names[f]]=await image('image/png',8,8,pixel);const data=new Float32Array(8*8*3);for(let y=0;y<8;y++)for(let x=0;x<8;x++)data.set(pixel(x,y).map(linear),(y*8+x)*3);grids.push(data);}
      const cube=await prepareEnvironmentImages(n=>faces[n],4,{projection:'cube',includeSky:false}),sample=cubeSampler(8,grids),reference=bakeCube(sample,4),shError=delta(cube.sh,diffuseSH(sample));let different=0;for(let m=0;m<reference.length;m++)for(let f=0;f<6;f++)for(let i=0;i<reference[m].faces[f].length;i++)different+=Number(reference[m].faces[f][i]!==cube.cube[m].faces[f][i]);if(different||shError)throw Error('Cube exact parity '+different+'/'+shError);
      const invalid=await image('image/png',8,4,()=>rgb);let rejected=false;try{await prepareEnvironmentImages(n=>n==='back'?invalid:faces[n],4,{projection:'cube',includeSky:false});}catch(e){rejected=/square|equal/.test(e.message);}if(!rejected)throw Error('Invalid cube accepted');
      return {passed:true,results,cube:{different,shError},invalidRejected:rejected};
    }''',entry)
    assert not errors,errors
    print(json.dumps(result));browser.close()
