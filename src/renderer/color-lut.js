import { half } from './environment.js';
export const LUT_LOOKS=Object.freeze({natural:'Natural',cinematic:'Cinematográfico',warm:'Cálido',cool:'Frío',tealOrange:'Teal & Orange',vintage:'Vintage',noir:'Blanco y negro'});
const clamp=x=>Math.max(0,Math.min(1,x));
const luma=(r,g,b)=>.2126*r+.7152*g+.0722*b;
// Original, display-referred creative looks. Not camera-log conversion LUTs.
export function gradeLook(look,r,g,b){
 if(!Object.hasOwn(LUT_LOOKS,look))throw Error('LUT desconocida: '+look);
 const y=luma(r,g,b),shadow=(1-y)**2,light=y*y,mid=4*y*(1-y);
 let saturation=1,contrast=1,lift=0,offset=[0,0,0];
 switch(look){
  case 'natural': saturation=1.04;contrast=1.025;break;
  case 'cinematic': saturation=.86;contrast=1.13;lift=.018;offset=[.032*light-.015*shadow,.008*shadow,-.028*light+.034*shadow];break;
  case 'warm': saturation=1.03;offset=[.075*mid,.022*mid,-.06*mid];break;
  case 'cool': saturation=.94;offset=[-.045*mid,.014*mid,.06*mid];break;
  case 'tealOrange': saturation=.9;contrast=1.08;offset=[.12*light-.065*shadow,.025*shadow+.015*light,.075*shadow-.09*light];break;
  case 'vintage': saturation=.72;contrast=.88;lift=.035;offset=[.055*mid,.018*mid,-.045*mid];break;
  case 'noir': saturation=0;contrast=1.15;break;
 }
 return [r,g,b].map((c,i)=>clamp((y+(c-y)*saturation-.5)*contrast+.5+lift+offset[i]));
}
export function generateLUT(look,size=17){
 if(![17,33].includes(size))throw Error('Resolución LUT nativa no válida');
 const data=new Float32Array(size**3*3);let p=0;
 for(let b=0;b<size;b++)for(let g=0;g<size;g++)for(let r=0;r<size;r++){data.set(gradeLook(look,r/(size-1),g/(size-1),b/(size-1)),p);p+=3;}
 return {title:LUT_LOOKS[look],size,min:[0,0,0],max:[1,1,1],data};
}
export function parseCube(text){
 if(typeof text!=='string'||text.length>24*1024*1024)throw Error('LUT .cube demasiado grande');
 let title='Personalizada',size=0,min=[0,0,0],max=[1,1,1],data=null,p=0;const seen=new Set();
 const number=s=>{if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s)||!Number.isFinite(Number(s)))throw Error('Número LUT inválido: '+s);return Number(s);};
 for(const raw of text.replace(/^\uFEFF/,'').split(/\r?\n/)){
  const line=raw.replace(/#(?=(?:[^"\n]*"[^"\n]*")*[^"\n]*$).*/,'').trim();if(!line)continue;
  const [key,...args]=line.split(/\s+/);
  if(/^[A-Za-z_]/.test(key)){
   if(p)throw Error('Cabecera LUT después de los datos');if(seen.has(key))throw Error('Cabecera LUT repetida: '+key);seen.add(key);
   if(key==='TITLE'){title=line.slice(5).trim().replace(/^"|"$/g,'').slice(0,100);continue;}
   if(key==='LUT_3D_SIZE'){if(args.length!==1)throw Error('LUT_3D_SIZE inválido');size=number(args[0]);if(!Number.isInteger(size)||size<2||size>65)throw Error('LUT 3D admite tamaños de 2 a 65');data=new Float32Array(size**3*3);continue;}
   if(key==='LUT_1D_SIZE'||key==='LUT_1D_INPUT_RANGE')throw Error('LUT 1D o shaper combinado aún no soportado');
   if(key==='DOMAIN_MIN'||key==='DOMAIN_MAX'){if(args.length!==3)throw Error('Dominio LUT inválido');const values=args.map(number);if(key==='DOMAIN_MIN')min=values;else max=values;continue;}
   if(key==='LUT_3D_INPUT_RANGE'){if(args.length!==2)throw Error('Rango LUT inválido');const values=args.map(number);min=Array(3).fill(values[0]);max=Array(3).fill(values[1]);continue;}
   throw Error('Cabecera LUT no soportada: '+key);
  }
  if(!data||args.length!==2||p+3>data.length)throw Error('Cantidad o formato de muestras LUT inválido');
  for(const v of [key,...args]){const x=number(v);if(Math.abs(x)>65504)throw Error('Muestra LUT fuera de rango FP16');data[p++]=x;}
 }
 if(!data||p!==data.length)throw Error(`LUT incompleta: ${p/3} muestras; esperadas ${size**3}`);
 if(seen.has('LUT_3D_INPUT_RANGE')&&(seen.has('DOMAIN_MIN')||seen.has('DOMAIN_MAX')))throw Error('Dominio LUT ambiguo');
 // Ensure finite, nonzero ranges after conversion to shader floats.
 if(min.some((x,i)=>!Number.isFinite(Math.fround(x))||!Number.isFinite(Math.fround(max[i]))||Math.fround(max[i])<=Math.fround(x)||!Number.isFinite(Math.fround(1/(max[i]-x)))||Math.fround(1/(max[i]-x))===0))throw Error('Dominio LUT inválido');
 return {title,size,min,max,data};
}
export function packLUT(lut){const data=new Uint16Array(lut.size**3*4);for(let i=0,j=0;i<data.length;i+=4,j+=3){for(let k=0;k<3;k++){const v=lut.data[j+k];data[i+k]=half(Math.abs(v))|(v<0?0x8000:0);}data[i+3]=0x3c00;}return data;}
export function uploadLUT(device,resources,lut){
 const n=lut.size,bytes=n**3*8;if(n>(device.limits?.maxTextureDimension3D??256))throw Error('LUT demasiado grande para GPU');
 const texture=resources.texture('Color LUT '+lut.title,{dimension:'3d',size:[n,n,n],format:'rgba16float',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST},bytes);
 try{device.queue.writeTexture({texture},packLUT(lut),{bytesPerRow:n*8,rowsPerImage:n},[n,n,n]);return {texture,view:texture.createView({dimension:'3d'}),bytes,min:lut.min,max:lut.max,size:n,title:lut.title};}
 catch(e){resources.release(texture);throw e;}
}
export class ColorLUT {
 constructor(device,resources){this.device=device;this.resources=resources;this.enabled=false;this.intensity=.65;this.look='natural';this.resolution=17;this.custom=null;this.revision=0;this.active=null;}
 init(){this.fallback=uploadLUT(this.device,this.resources,{title:'fallback',size:1,min:[0,0,0],max:[1,1,1],data:new Float32Array(3)});}
 setLook(name){if(name==='custom'?!this.custom:!Object.hasOwn(LUT_LOOKS,name))throw Error('LUT no disponible: '+name);this.look=name;return this;}
 loadCube(text){const lut=parseCube(text);this.custom=lut;this.revision++;this.look='custom';return lut;}
 prepare(active){
  if(!active){if(this.active){this.resources.release(this.active.texture);this.active=null;this.key=null;}return this.fallback;}
  const key=this.look==='custom'?`custom:${this.revision}`:`${this.look}:${this.resolution}`;
  if(this.key===key&&this.active)return this.active;
  const lut=this.look==='custom'?this.custom:generateLUT(this.look,this.resolution===33?33:17);
  if(!lut)throw Error('No hay LUT personalizada');const next=uploadLUT(this.device,this.resources,lut);
  if(this.active)this.resources.release(this.active.texture);this.active=next;this.key=key;return next;
 }
 get bytes(){return this.active?.bytes??0;}
}
