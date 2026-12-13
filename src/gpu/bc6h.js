// Unsigned BC6H, mode 11 (one subset, two independent 10-bit RGB endpoints).
// Bit layout and reconstruction: Khronos Data Format, BPTC BC6H; D3D11 BC6H format.
export const bc6hBytes=(width,height)=>Math.ceil(width/4)*Math.ceil(height/4)*16;
export const supportsBC6H=(device,width,height)=>!!device.features?.has('texture-compression-bc')&&width%4===0&&height%4===0;
const weights=[0,4,9,13,17,21,26,30,34,38,43,47,51,55,60,64];
const unquantize=q=>q===0?0:q===1023?65535:q*64+32;
const endpoint=q=>(unquantize(q)*31)>>6;
const quantize=h=>{const q=Math.max(0,Math.min(1023,Math.round((h-15)/31)));return q===0&&h>23?1:q===1022&&h-endpoint(q)>endpoint(1023)-h?1023:q;};
// Reused per import or cube allocation; no per-block arrays or full-image copy.
export function createBC6HEncoder(toHalf){
    const pixels=new Uint16Array(48),a=new Uint16Array(3),b=new Uint16Array(3),indices=new Uint8Array(16),palette=new Uint16Array(48),words=new Uint32Array(4);
    // RGBE input uses a small conversion table, scoped to this encoder. Half input needs none.
    const table=toHalf?new Uint16Array(65536):null;
    if(table)for(let e=1;e<256;e++){const scale=2**(e-136);for(let v=0;v<256;v++)table[e*256+v]=toHalf(v*scale);}
    let bit=0;
    function put(value,n){const w=bit>>>5,s=bit&31;words[w]|=value<<s;if(s+n>32)words[w+1]|=value>>>(32-s);bit+=n;}
    function block(out,offset){
        let mr=0,mg=0,mb=0;
        for(let j=0;j<48;j+=3){mr+=pixels[j];mg+=pixels[j+1];mb+=pixels[j+2];}
        mr/=16;mg/=16;mb/=16;
        let first=0,last=0,far=-1;
        for(let j=0;j<48;j+=3){const r=pixels[j]-mr,g=pixels[j+1]-mg,b=pixels[j+2]-mb,d=r*r+g*g+b*b;if(d>far){far=d;first=j;}}
        far=-1;
        for(let j=0;j<48;j+=3){const r=pixels[j]-pixels[first],g=pixels[j+1]-pixels[first+1],b=pixels[j+2]-pixels[first+2],d=r*r+g*g+b*b;if(d>far){far=d;last=j;}}
        for(let c=0;c<3;c++){a[c]=quantize(pixels[first+c]);b[c]=quantize(pixels[last+c]);const l=unquantize(a[c]),h=unquantize(b[c]);for(let i=0;i<16;i++)palette[i*3+c]=(((l*(64-weights[i])+h*weights[i]+32)>>6)*31)>>6;}
        const r=palette[45]-palette[0],g=palette[46]-palette[1],blue=palette[47]-palette[2],norm=r*r+g*g+blue*blue;
        for(let j=0;j<16;j++){
            const p=j*3,pr=pixels[p],pg=pixels[p+1],pb=pixels[p+2];
            const center=norm?Math.max(0,Math.min(15,Math.round(15*((pr-palette[0])*r+(pg-palette[1])*g+(pb-palette[2])*blue)/norm))):0;
            let best=Infinity,idx=center;
            for(let i=Math.max(0,center-1);i<=Math.min(15,center+1);i++){const k=i*3,dr=pr-palette[k],dg=pg-palette[k+1],db=pb-palette[k+2],d=dr*dr+dg*dg+db*db;if(d<best){best=d;idx=i;}}
            indices[j]=idx;
        }
        const swap=indices[0]>=8;words.fill(0);bit=0;put(3,5);
        for(let c=0;c<3;c++)put((swap?b:a)[c],10);
        for(let c=0;c<3;c++)put((swap?a:b)[c],10);
        for(let i=0;i<16;i++)put(swap?15-indices[i]:indices[i],i===0?3:4);
        for(let w=0;w<4;w++){const v=words[w],p=offset+w*4;out[p]=v;out[p+1]=v>>>8;out[p+2]=v>>>16;out[p+3]=v>>>24;}
    }
    // Source is a contiguous RGBA16F or RGBE band. Pad only the small mip tail by edge replication.
    function encode(source,width,height,out,rgbe=false,blockRow=0,rows=Math.ceil(height/4),firstBlock=0,blockCount=Math.ceil(width/4)-firstBlock){
        let offset=0;
        for(let by=blockRow;by<blockRow+rows;by++)for(let bx=firstBlock*4;bx<Math.min(width,(firstBlock+blockCount)*4);bx+=4){
            for(let y=0;y<4;y++){const row=Math.min(height-1,by*4+y)*width*4;for(let x=0;x<4;x++){const j=row+Math.min(width-1,bx+x)*4,p=(y*4+x)*3;
                if(rgbe){const e=source[j+3]*256;pixels[p]=table[e+source[j]];pixels[p+1]=table[e+source[j+1]];pixels[p+2]=table[e+source[j+2]];}
                else{pixels[p]=source[j];pixels[p+1]=source[j+1];pixels[p+2]=source[j+2];}
            }}
            block(out,offset);offset+=16;
        }
        return offset;
    }
    return {encode,scratchBytes:pixels.byteLength+a.byteLength+b.byteLength+indices.byteLength+palette.byteLength+words.byteLength+(table?.byteLength??0)};
}
