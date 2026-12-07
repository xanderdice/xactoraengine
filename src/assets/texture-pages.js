// Persistent mip-0 source layout. Disk tiles are independent, fixed-size RGBA8
// pages, padded at edges. This is not GPU virtual residency or a mip pyramid.
export function texturePageLayout(width,height,tileSize=256){
    if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||!Number.isInteger(tileSize)||tileSize<4||tileSize>1024||tileSize&(tileSize-1))throw Error('Invalid texture page dimensions');
    const columns=Math.ceil(width/tileSize),rows=Math.ceil(height/tileSize),tileBytes=tileSize*tileSize*4,bytes=columns*rows*tileBytes,stripBytes=columns*tileBytes;
    if(!Number.isSafeInteger(bytes))throw Error('Texture pages exceed safe address range');
    return {version:1,width,height,tileSize,columns,rows,tileBytes,bytes,stripBytes,format:'rgba8',mip:0};
}
export function texturePageRange(layout,x,y){
    const p=texturePageLayout(layout.width,layout.height,layout.tileSize);
    if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||y<0||x>=p.columns||y>=p.rows)throw Error('Invalid texture page coordinates');
    return {offset:(y*p.columns+x)*p.tileBytes,bytes:p.tileBytes,width:Math.min(p.tileSize,p.width-x*p.tileSize),height:Math.min(p.tileSize,p.height-y*p.tileSize)};
}
