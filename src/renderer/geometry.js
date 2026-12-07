// Local AABB of the interleaved position/normal/UV geometry; computed at upload, not per frame.
export function geometryBounds(geometry,bounds={low:[Infinity,Infinity,Infinity],high:[-Infinity,-Infinity,-Infinity]},start=0,end=geometry.vertices.length){
    const {low,high}=bounds,v=geometry.vertices;
    for(let i=start;i<end;i+=8)for(let a=0;a<3;a++){low[a]=Math.min(low[a],v[i+a]);high[a]=Math.max(high[a],v[i+a]);}
    return bounds;
}
const solidBoxes=new WeakSet();
// Only the built-in, closed box primitive is eligible; verify its arrays at upload.
export function isSolidBoxGeometry(g){if(!solidBoxes.has(g))return false;const canonical=boxGeometry();return g.radius>=canonical.radius&&g.vertices.length===canonical.vertices.length&&g.indices.length===canonical.indices.length&&g.vertices.every((v,i)=>v===canonical.vertices[i])&&g.indices.every((v,i)=>v===canonical.indices[i]);}
export function boxGeometry() {
    const v = [], i = [];
    const faces = [[[1, 0, 0], [1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 0, -1], [-1, 0, 0], [0, 1, 0]]];
    for (const [p, n, u, w] of faces) {
        const base = v.length / 8;
        for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]])
            v.push(...p.map((q, k) => (q + a * u[k] + b * w[k]) * .5), ...n, (a + 1) / 2, (b + 1) / 2);
        i.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const g={ vertices: new Float32Array(v), indices: new Uint16Array(i), radius: Math.sqrt(3) / 2 };solidBoxes.add(g);return g;
}
export function sphereGeometry(segments = 24, rings = 16) {
    if (segments < 3 || rings < 2 || (segments + 1) * (rings + 1) > 65535)
        throw Error('Invalid sphere geometry');
    const v = [], i = [];
    for (let y = 0; y <= rings; y++) {
        const t = y / rings * Math.PI;
        for (let x = 0; x <= segments; x++) {
            const a = x / segments * 2 * Math.PI, n = [Math.sin(t) * Math.cos(a), Math.cos(t), Math.sin(t) * Math.sin(a)];
            v.push(...n.map(q => q * .5), ...n, x / segments, y / rings);
        }
    }
    for (let y = 0; y < rings; y++)
        for (let x = 0; x < segments; x++) {
            const a = y * (segments + 1) + x, b = a + segments + 1;
            i.push(a, a + 1, b, b, a + 1, b + 1);
        }
    return { vertices: new Float32Array(v), indices: new Uint16Array(i), radius: .5 };
}
// Upright capsule, centered at origin. A separate equator ring at each end
// of the cylindrical section preserves both the silhouette and normals.
export function capsuleGeometry(radius=.35,height=1.8,segments=16,hemisphereRings=6){
    if(!Number.isFinite(radius)||!Number.isFinite(height)||radius<=0||height<2*radius||!Number.isInteger(segments)||segments<3||!Number.isInteger(hemisphereRings)||hemisphereRings<2||(segments+1)*(2*hemisphereRings+2)>65535)throw Error('Invalid capsule geometry');
    const v=[],indices=[],segment=height/2-radius,rows=2*hemisphereRings+2;
    for(let y=0;y<rows;y++){
        const upper=y<=hemisphereRings,t=(upper?y:y-1)/hemisphereRings*Math.PI/2;
        for(let x=0;x<=segments;x++){
            const a=x/segments*2*Math.PI,n=[Math.sin(t)*Math.cos(a),Math.cos(t),Math.sin(t)*Math.sin(a)];
            v.push(n[0]*radius,n[1]*radius+(upper?segment:-segment),n[2]*radius,...n,x/segments,y/(rows-1));
        }
    }
    for(let y=0;y<rows-1;y++)for(let x=0;x<segments;x++){const a=y*(segments+1)+x,b=a+segments+1;indices.push(a,a+1,b,b,a+1,b+1);}
    return {vertices:new Float32Array(v),indices:new Uint16Array(indices),radius:height/2};
}
