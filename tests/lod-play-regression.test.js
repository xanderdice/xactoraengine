import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Renderer } from '../src/renderer/renderer.js';

function geometry(){
    const vertices=new Float32Array(16*16*8),indices=[];
    for(let y=0;y<16;y++)for(let x=0;x<16;x++){
        const i=(y*16+x)*8;
        vertices.set([x,y,0,0,0,1,x/15,y/15],i);
    }
    for(let y=0;y<15;y++)for(let x=0;x<15;x++){
        const a=y*16+x,b=a+1,c=a+16,d=c+1;
        indices.push(a,b,c,b,d,c);
    }
    return {vertices,indices:new Uint16Array(indices),radius:12};
}

test('LOD cooking callback stays on main thread and is never sent to Worker',async()=>{
    const base={uv2:undefined},g=geometry();
    let callbackCount=0,workerCount=0;
    const renderer={disposed:false,meshes:new Set([base]),resourcePolicy:null,
        lodJobs:{generate:async(geometry,options)=>{
            workerCount++;
            assert.equal(Object.hasOwn(options,'onLODCooked'),false);
            structuredClone(options);
            return [geometry];
        }},
        createMesh:()=>({vertex:{},index:{},uv2:undefined}),
        lod:{set:()=>{}}
    };
    const result=await Renderer.prototype.generateLOD.call(renderer,base,g,{
        minTriangles:1,ratios:[.5],onLODCooked:async levels=>{
            callbackCount++;
            assert.equal(levels.length,1);
        }
    });
    assert.equal(result.length,1);
    assert.equal(workerCount,1);
    assert.equal(callbackCount,1);
});

test('editor stylesheet route is explicitly allowlisted without exposing source modules',async()=>{
    const server=await readFile(new URL('../editor/server.js',import.meta.url),'utf8');
    assert.match(server,/if\(path==='\/src\/core\/game-ui\.css'\)/);
    assert.ok(server.indexOf("if(path==='/src/core/game-ui.css')")<server.indexOf("if(path.startsWith('/src/'))"));
    assert.match(server,/if\(path\.startsWith\('\/src\/'\)\)throw Error/);
    const css=await readFile(new URL('../src/core/game-ui.css',import.meta.url),'utf8');
    assert.ok(css.length>0);
});
