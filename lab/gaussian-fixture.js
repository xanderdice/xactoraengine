// Deterministic anisotropic 3DGS input, including explicit normal and wind weight.
export function gaussianFixture(count=64,{logScale,nearGuard=false}={}){
 const fields=['x','y','z','scale_0','scale_1','scale_2','rot_0','rot_1','rot_2','rot_3','opacity','f_dc_0','f_dc_1','f_dc_2','nx','ny','nz','wind_weight'];
 const header=new TextEncoder().encode(['ply','format binary_little_endian 1.0','element vertex '+count,...fields.map(f=>'property float '+f),'end_header',''].join('\n'));
 const bytes=new Uint8Array(header.length+count*fields.length*4);bytes.set(header);const d=new DataView(bytes.buffer);
 for(let i=0;i<count;i++){const v=[(i%8-3.5)*.11,(Math.floor(i/8)%8-3.5)*.11,Math.floor(i/64)*.15,logScale??Math.log(.085),logScale??Math.log(.06),logScale??Math.log(.025),1,0,0,0,3,1.6,-1,-1,0,0,-1,1];if(nearGuard&&i===count-1)v.splice(0,6,0,0,-2.8,Math.log(2),Math.log(2),Math.log(.3));v.forEach((x,k)=>d.setFloat32(header.length+(i*fields.length+k)*4,x,true));}return bytes;
}
