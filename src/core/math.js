export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const vec3 = (x = 0, y = 0, z = 0) => new Float32Array([x, y, z]);
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// Exact norm for axis-aligned vectors; preserve native hypot for general inputs.
export function vectorLength(v){
    if(v.length!==3)return Math.hypot(...v);
    const x=v[0],y=v[1],z=v[2];
    if(x===0){if(z===0)return Math.abs(y);if(y===0)return Math.abs(z);}
    if(y===0&&z===0)return Math.abs(x);
    return Math.hypot(x,y,z);
}
// Compare against a positive tolerance without a norm when a component
// already decides the result. Near the boundary use the original norm,
// retaining its rounding and handling of non-finite or unusual vectors.
export function lengthExceeds(v,limit){
    if(v.length===3&&limit>0&&Number.isFinite(limit)){
        const max=Math.max(Math.abs(v[0]),Math.abs(v[1]),Math.abs(v[2]));
        if(max>limit)return true;
        if(max<=limit*.5)return false;
    }
    return vectorLength(v)>limit;
}
export const add3=(a,b,k=1)=>a.map((v,i)=>v+b[i]*k);
export const sub3=(a,b)=>a.map((v,i)=>v-b[i]);
export const cross3=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const multiplyQuat=(a,b)=>[a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];
export function fromEuler(r,out=null,offset=0){
    if(!Array.isArray(r)&&!ArrayBuffer.isView(r))r=Array.from(r);
    const x=r[offset]*.5,y=r[offset+1]*.5,z=r[offset+2]*.5,cx=Math.cos(x),sx=Math.sin(x),cy=Math.cos(y),sy=Math.sin(y),cz=Math.cos(z),sz=Math.sin(z);
    out??=[0,0,0,0];out[0]=sx*cy*cz-cx*sy*sz;out[1]=cx*sy*cz+sx*cy*sz;out[2]=cx*cy*sz-sx*sy*cz;out[3]=cx*cy*cz+sx*sy*sz;return out;
}
export function quatToEuler(q){const [x,y,z,w]=q,s=2*(w*y-z*x);if(Math.abs(s)>=1-1e-10)return [0,Math.sign(s)*Math.PI/2,Math.atan2(2*(w*z-x*y),1-2*(x*x+z*z))];return [Math.atan2(2*(w*x+y*z),1-2*(x*x+y*y)),Math.asin(Math.max(-1,Math.min(1,s))),Math.atan2(2*(w*z+x*y),1-2*(y*y+z*z))];}
export function rotateVectorQuat(q,offset){const u=q.slice(0,3),t=cross3(u,offset).map(x=>2*x),v=cross3(u,t);return offset.map((x,i)=>x+q[3]*t[i]+v[i]);}
export const finite3 = v => v?.length === 3 && Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]);
export function normalize(a, out = vec3()) {
    const n = Math.hypot(...a) || 1;
    for (let i = 0; i < 3; i++)
        out[i] = a[i] / n;
    return out;
}
export function cross(a, b, out = vec3()) {
    const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0];
    out[0] = x; out[1] = y; out[2] = z;
    return out;
}
export function identity(out = new Float32Array(16)) {
    out.fill(0);
    out[0] = out[5] = out[10] = out[15] = 1;
    return out;
}
// Optional element offsets allow packed skeletal matrices to share the same
// multiplication without allocating temporary TypedArray views for every bone.
export function multiply(a, b, out = new Float32Array(16), aOffset = 0, bOffset = 0, outOffset = 0, columns = 4) {
    for (let c = 0; c < columns; c++) {
        const j = c * 4, k = bOffset + j, x = b[k], y = b[k + 1], z = b[k + 2], w = b[k + 3];
        const i=aOffset,o=outOffset+j;
        out[o]=a[i]*x+a[i+4]*y+a[i+8]*z+a[i+12]*w;
        out[o+1]=a[i+1]*x+a[i+5]*y+a[i+9]*z+a[i+13]*w;
        out[o+2]=a[i+2]*x+a[i+6]*y+a[i+10]*z+a[i+14]*w;
        out[o+3]=a[i+3]*x+a[i+7]*y+a[i+11]*z+a[i+15]*w;
    }
    return out;
}
// XYZ Euler angles in radians, Rz * Ry * Rx, column-major.
export function compose(p, r, s, out = new Float32Array(16)) {
    const x=r[0],y=r[1],z=r[2], cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z);
    if (out.length < 16) throw new RangeError('Transform matrix requires 16 elements');
    const a = s[0], b = s[1], c = s[2], px = p[0], py = p[1], pz = p[2];
    out[0] = cz * cy * a; out[1] = sz * cy * a; out[2] = -sy * a; out[3] = 0;
    out[4] = (cz * sy * sx - sz * cx) * b; out[5] = (sz * sy * sx + cz * cx) * b; out[6] = cy * sx * b; out[7] = 0;
    out[8] = (cz * sy * cx + sz * sx) * c; out[9] = (sz * sy * cx - cz * sx) * c; out[10] = cy * cx * c; out[11] = 0;
    out[12] = px; out[13] = py; out[14] = pz; out[15] = 1;
    return out;
}
// Shared shortest-arc quaternion interpolation (also used by skeletal tracks).
export function slerpQuat(a,b,t,out,ia=0,ib=0,io=0){
    let d=0;for(let i=0;i<4;i++)d+=a[ia+i]*b[ib+i];
    const sign=d<0?-1:1;d=Math.min(1,Math.abs(d));let u=1-t,v=t;
    if(d<.9995){const angle=Math.acos(d),sin=Math.sin(angle);u=Math.sin(u*angle)/sin;v=Math.sin(v*angle)/sin;}
    v*=sign;let n=0;for(let i=0;i<4;i++){const x=a[ia+i]*u+b[ib+i]*v;out[io+i]=x;n+=x*x;}
    n=Math.sqrt(n);for(let i=0;i<4;i++)out[io+i]/=n;return out;
}
export function perspective(fov, aspect, near, far, out = new Float32Array(16)) {
    out.fill(0);
    const f = 1 / Math.tan(fov / 2);
    out[0] = f / aspect;
    out[5] = f;
    out[10] = far / (near - far);
    out[11] = -1;
    out[14] = near * far / (near - far);
    return out;
}
// Left-handed world; camera space retains -Z depth.
export function lookAt(eye, target, up = [0, 1, 0], out = new Float32Array(16)) {
    const z = normalize([eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]]);
    let x = normalize(cross(z, up));
    if (Math.hypot(...x) < 0.001)
        x = normalize(cross(z, [0, 0, 1]));
    const y = cross(x, z);
    out.set([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
    return out;
}
export function frustumPlanes(m, out = new Float32Array(24)) {
    const signs = [[3, 0, 1], [3, 0, -1], [3, 1, 1], [3, 1, -1], [2, 2, 0], [3, 2, -1]];
    for (let i = 0; i < 6; i++) {
        const [a, b, s] = signs[i];
        let j = i * 4;
        for (let k = 0; k < 4; k++)
            out[j + k] = m[k * 4 + a] + s * m[k * 4 + b];
        const n = Math.hypot(out[j], out[j + 1], out[j + 2]) || 1;
        for (let k = 0; k < 4; k++)
            out[j + k] /= n;
    }
    return out;
}
export function sphereVisible(planes, center, radius) {
    for (let i = 0; i < 24; i += 4)
        if (planes[i] * center[0] + planes[i + 1] * center[1] + planes[i + 2] * center[2] + planes[i + 3] < -radius)
            return false;
    return true;
}
// Right-handed orthographic projection, WebGPU depth range [0, 1].
export function orthographic(left, right, bottom, top, near, far, out = new Float32Array(16)) {
    out.fill(0);
    out[0] = 2 / (right - left); out[5] = 2 / (top - bottom);
    out[10] = 1 / (near - far); out[12] = -(right + left) / (right - left);
    out[13] = -(top + bottom) / (top - bottom); out[14] = near / (near - far); out[15] = 1;
    return out;
}

// Largest column length (the existing primitive collider scale convention).
export function maxAxisScale(m){return Math.max(Math.hypot(m[0],m[1],m[2]),Math.hypot(m[4],m[5],m[6]),Math.hypot(m[8],m[9],m[10]));}
// Conservative spectral-norm bound for affine transforms, including shear.
export function matrixScaleBound(m,offset=0){
    const ax=m[offset],   ay=m[offset+1], az=m[offset+2];
    const bx=m[offset+4], by=m[offset+5], bz=m[offset+6];
    const cx=m[offset+8], cy=m[offset+9], cz=m[offset+10];
    // Largest absolute row sum of MᵀM bounds squared stretch, including shear.
    const ab=Math.abs(ax*bx+ay*by+az*bz);
    const ac=Math.abs(ax*cx+ay*cy+az*cz);
    const bc=Math.abs(bx*cx+by*cy+bz*cz);
    return Math.sqrt(Math.max(
        ax*ax+ay*ay+az*az+ab+ac,
        bx*bx+by*by+bz*bz+ab+bc,
        cx*cx+cy*cy+cz*cz+ac+bc
    ));
}

// Accept separate min/max arrays or two ranges of the same packed output.
export function writeWorldBounds(bounds,matrix,offset,low,high,highOffset=0){
    for(let axis=0;axis<3;axis++){
        let min=matrix[offset+12+axis],max=min;
        for(let k=0;k<3;k++){
            const scale=matrix[offset+k*4+axis];
            const a=scale*bounds.low[k],b=scale*bounds.high[k];
            min+=Math.min(a,b);
            max+=Math.max(a,b);
        }
        low[axis]=min;
        high[highOffset+axis]=max;
    }
}
export function worldBounds(bounds,matrix){
    const low=[0,0,0],high=[0,0,0];
    writeWorldBounds(bounds,matrix,0,low,high);
    return {low,high};
}

// Solve A*x=v for a parent affine linear basis; reject singular parents.
export function parentLocalDelta(parent,v) {
    if(!parent)return Array.from(v);
    const column=i=>Array.from(parent.slice(i*4,i*4+3));
    const a=column(0),b=column(1),c=column(2),bc=cross3(b,c),det=dot(a,bc);
    if(!Number.isFinite(det)||Math.abs(det)<=1e-10*Math.hypot(...a)*Math.hypot(...b)*Math.hypot(...c))return null;
    return [dot(v,bc)/det,dot(v,cross3(c,a))/det,dot(v,cross3(a,b))/det];
}

export function composeQuatTRS(trs,k,out){const x=trs[k+3],y=trs[k+4],z=trs[k+5],w=trs[k+6],xx=x*x,yy=y*y,zz=z*z,xy=x*y,xz=x*z,yz=y*z,wx=w*x,wy=w*y,wz=w*z;
    out[0]=(1-2*(yy+zz))*trs[k+7];out[1]=2*(xy+wz)*trs[k+7];out[2]=2*(xz-wy)*trs[k+7];out[3]=0;
    out[4]=2*(xy-wz)*trs[k+8];out[5]=(1-2*(xx+zz))*trs[k+8];out[6]=2*(yz+wx)*trs[k+8];out[7]=0;
    out[8]=2*(xz+wy)*trs[k+9];out[9]=2*(yz-wx)*trs[k+9];out[10]=(1-2*(xx+yy))*trs[k+9];out[11]=0;
    out[12]=trs[k];out[13]=trs[k+1];out[14]=trs[k+2];out[15]=1;return out;
}
