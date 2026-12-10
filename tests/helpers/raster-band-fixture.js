// Node worker transport test: only the native decoder/canvas are doubled.
globalThis.createImageBitmap=async blob=>{const bytes=new Uint8Array(await blob.arrayBuffer());return {width:bytes.length>=12?(bytes[9]<<8)|bytes[10]:4096,height:bytes.length>=12?(bytes[7]<<8)|bytes[8]:19,close(){}};};
globalThis.OffscreenCanvas=class{
    constructor(width,height){this.width=width;this.height=height;}
    getContext(){let y=0;return {drawImage(_bitmap,_x,row){y=row;},getImageData:()=>{const data=new Uint8ClampedArray(this.width*this.height*4);for(let r=0;r<this.height;r++)data.fill(y+r,r*this.width*4,(r+1)*this.width*4);return {data};}};}
};
export {prepareAssetTask} from '../../src/assets/glb.js';
