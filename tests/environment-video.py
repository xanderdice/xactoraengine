"""Native media decode/seek/cleanup independently of WebGPU. No runtime dependency."""
from pathlib import Path
import base64,json,os
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
def uri(code):return 'data:text/javascript;base64,'+base64.b64encode(code.encode()).decode()
bindings=uri((root/'src/gpu/bindings.js').read_text())
entry=uri((root/'src/renderer/environment-video.js').read_text().replace("'../gpu/bindings.js'",json.dumps(bindings)))
fixtures={e:base64.b64encode((root/f'editor/audits/assets/environment-video.{e}').read_bytes()).decode() for e in ['webm','mp4']}
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
    page=browser.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    result=page.evaluate('''async ({entry,fixtures})=>{
      const {openEnvironmentVideo}=await import(entry),results=[];
      for(const [ext,bytes] of Object.entries(fixtures)){
        if(ext==='mp4'&&!document.createElement('video').canPlayType('video/mp4; codecs="avc1.64000a"')){results.push({ext,status:'unsupported'});continue;}
        const {video,close}=await openEnvironmentVideo(new Blob([Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))],{type:'video/'+ext}),{loop:false});
        const canvas=document.createElement('canvas');canvas.width=64;canvas.height=32;const ctx=canvas.getContext('2d',{willReadFrequently:true});
        async function seek(time){await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('seek timeout')),5000);video.addEventListener('seeked',()=>{clearTimeout(timer);resolve();},{once:true});video.currentTime=time;});ctx.drawImage(video,0,0);return Array.from(ctx.getImageData(16,16,1,1).data);}
        if(video.videoWidth!==64||video.videoHeight!==32||!video.muted||video.loop)throw Error('Unexpected media settings');
        const a=await seek(.3),frame=new VideoFrame(video),b=await seek(1.3);if(Math.max(...a.map((v,i)=>Math.abs(v-b[i])))<100)throw Error('Frames did not change');ctx.drawImage(frame,0,0);const held=Array.from(ctx.getImageData(16,16,1,1).data);if(Math.max(...a.map((v,i)=>Math.abs(v-held[i])))>2)throw Error('Held VideoFrame changed');frame.close();if(frame.codedWidth!==0)throw Error('VideoFrame not closed');close();if(video.hasAttribute('src'))throw Error('Media still referenced');results.push({ext,status:'measured',first:a,second:b,held,closed:true});
      }
      return {passed:true,results};
    }''',{'entry':entry,'fixtures':fixtures})
    assert not errors,errors
    print(json.dumps(result));browser.close()
