export const vec3 = (x = 0, y = 0, z = 0) => new Float32Array([x, y, z]);
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const add3=(a,b,k=1)=>a.map((v,i)=>v+b[i]*k);
export const sub3=(a,b)=>a.map((v,i)=>v-b[i]);
export const cross3=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const multiplyQuat=(a,b)=>[a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];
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
export function multiply(a, b, out = new Float32Array(16)) {
    for (let c = 0; c < 4; c++) {
        const j = c * 4, x = b[j], y = b[j + 1], z = b[j + 2], w = b[j + 3];
        for (let r = 0; r < 4; r++)
            out[j + r] = a[r] * x + a[r + 4] * y + a[r + 8] * z + a[r + 12] * w;
    }
    return out;
}
// XYZ Euler angles in radians, Rz * Ry * Rx, column-major.
export function compose(p, r, s, out = new Float32Array(16)) {
    const [x, y, z] = r, cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z);
    if (out.length < 16) throw new RangeError('Transform matrix requires 16 elements');
    const a = s[0], b = s[1], c = s[2], px = p[0], py = p[1], pz = p[2];
    out[0] = cz * cy * a; out[1] = sz * cy * a; out[2] = -sy * a; out[3] = 0;
    out[4] = (cz * sy * sx - sz * cx) * b; out[5] = (sz * sy * sx + cz * cx) * b; out[6] = cy * sx * b; out[7] = 0;
    out[8] = (cz * sy * cx + sz * sx) * c; out[9] = (sz * sy * cx - cz * sx) * c; out[10] = cy * cx * c; out[11] = 0;
    out[12] = px; out[13] = py; out[14] = pz; out[15] = 1;
    return out;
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

export function worldBounds(b,m){
 const low=[0,0,0],high=[0,0,0];for(let a=0;a<3;a++){let l=m[12+a],h=l;for(let k=0;k<3;k++){const x=m[k*4+a]*b.low[k],y=m[k*4+a]*b.high[k];l+=Math.min(x,y);h+=Math.max(x,y);}low[a]=l;high[a]=h;}return {low,high};
}

// Solve A*x=v for a parent affine linear basis; reject singular parents.
export function parentLocalDelta(parent,v) {
    if(!parent)return Array.from(v);
    const column=i=>Array.from(parent.slice(i*4,i*4+3));
    const a=column(0),b=column(1),c=column(2),bc=cross3(b,c),det=dot(a,bc);
    if(!Number.isFinite(det)||Math.abs(det)<=1e-10*Math.hypot(...a)*Math.hypot(...b)*Math.hypot(...c))return null;
    return [dot(v,bc)/det,dot(v,cross3(c,a))/det,dot(v,cross3(a,b))/det];
}
