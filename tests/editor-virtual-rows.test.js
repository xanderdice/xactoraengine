import test from 'node:test';
import assert from 'node:assert/strict';
import {virtualGeometry,MAX_SCROLL_HEIGHT} from '../editor/public/virtual-rows.js';

test('virtual list renders bounded clusters and can reveal arbitrary rows in millions',()=>{
 for(const rows of [500,1_000_000,5_000_000,10_000_000])for(const stride of [32,118]){
  const view=640,gap=2,logical=rows*stride-gap;
  for(const index of [0,Math.floor(rows/3),Math.floor(rows/2),rows-1]){
   const g=virtualGeometry(rows,stride,gap,view,0,index);
   assert.equal(g.physical,Math.min(logical,MAX_SCROLL_HEIGHT));
   assert.ok(g.first<=index&&index<g.last);assert.ok(g.last-g.first<=3*Math.ceil(view/stride)+2);
   const y=g.top+(index-g.first)*stride-g.position;
   assert.ok(y>=-1e-6&&y+stride-gap<=view+1e-6);
   const roundtrip=virtualGeometry(rows,stride,gap,view,g.position);
   assert.ok(roundtrip.first<=index&&index<roundtrip.last);
  }
  const end=virtualGeometry(rows,stride,gap,view,MAX_SCROLL_HEIGHT);assert.equal(end.last,rows);
 }
});
test('virtual scroll handles empty and shrinking lists, ordinary uncompressed geometry',()=>{
 const g=virtualGeometry(0,32,2,640,900);assert.equal(g.physical,0);assert.equal(g.last,0);assert.equal(g.position,0);
 const small=virtualGeometry(10,32,2,640,99999);assert.equal(small.position,0);assert.equal(small.last,10);
 const ordinary=virtualGeometry(1000,32,2,640,1234);assert.equal(ordinary.position,1234);assert.equal(ordinary.top,ordinary.first*32);
});
