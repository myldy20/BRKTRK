// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const assert=require('node:assert/strict');
require('./studio/model.js');
require('./studio/riff.js');
const R=StudioRiff;

// Step entry shares the existing pad voicings, including string offsets.
for(const kind of ['note','fifth','power','oct','min','maj']){
  const shape=R.keyboard({},48,kind)[0];
  assert.deepEqual(R.stepHit(0,48,kind,2,32,null,0),shape);
  const top=127-(shape.at(-1)[1]-48);
  assert.equal(R.stepHit(3,top,kind,1,32,null,0).at(-1)[1],127);
  assert.deepEqual(R.stepHit(3,top+1,kind,1,32,null,0),[]);
}
assert.deepEqual(R.stepHit(32,60,'note',2,32,null,0),[]);
assert.equal(R.gate(R.stepHit(30,60,'note',2,31,null,0)[0]),53);
assert.equal(R.gate(R.stepHit(31,60,'note',1,32,null,0)[0]),53);

// A coarse-grid edit must respect an intervening 32nd or short cycle.
const hidden=[1,50,1,97,80,2,-12,53],chord=R.stepHit(0,48,'min',2,32,hidden,0);
assert.ok(chord.every(n=>R.at(n,0)+R.gate(n)<R.at(hidden,0)));
assert.equal(R.extend(chord,2,32,hidden,0),null);
assert.equal(R.extend(chord,2,2,null,0),null);
const original=[[0,48,2,111,90,2,-10,105],[0,55,2,93,80,1,3,100],[0,60,2,87,65,1]];
const saved=structuredClone(original);
const longer=R.extend(original,2,32,null,0);
assert.deepEqual(original,saved);
assert.equal(longer.stop,4);
assert.equal(R.extend(longer.notes,2,32,null,0).stop,6);
assert.deepEqual(longer.notes.map(n=>n.slice(3,6)),original.map(n=>n.slice(3,6)));
assert.deepEqual(longer.notes.map(n=>n[6]),[-10,3,0]);
assert.equal(R.extend(original,2,3,null,0).stop,3);
assert.equal(R.extend(original,2,32,[2,46,1,101,100,1],0),null);

// A later grid step can sound before the current step's swung boundary.
const early=[4,62,1,100,100,1,-30,53],late=[3,65,1,100,100,1,59,53];
const swung=R.stepHit(2,60,'note',1,32,early,45);
assert.equal(R.gate(swung[0]),35);
assert.equal(R.slide(swung[0],early,45),false);
assert.equal(R.extend(swung,1,32,late,45,early),null);
const beforeSwing=R.stepHit(1,60,'note',1,32,early,45);
const tied=R.extend(beforeSwing,1,32,late,45,early);
assert.equal(tied.stop,3);
assert.equal(R.slide(tied.notes[0],early,45),false);

// Test every swing phase, including an early note at the exact boundary.
for(const size of [1,2])for(let swing=0;swing<=45;swing++)for(let x=0;x<12;x+=size){
  const next=[x+size,61,1,100,100,1],after=[x+2*size,62,1,100,100,1,-12,50];
  const hit=R.stepHit(x,60,'note',size,32,next,swing);
  assert.equal(R.slide(hit[0],next,swing),false);
  const tie=R.extend(hit,size,32,after,swing);
  if(R.at(after,swing)-R.at(hit[0],swing)<=R.gate(hit[0])+1){
    assert.equal(tie,null,'No room before the early attack');
    continue;
  }
  assert.equal(tie.stop,x+size*2);
  assert.ok(R.gate(tie.notes[0])>R.gate(hit[0]));
  assert.equal(R.slide(tie.notes[0],after,swing),false);
  assert.equal(R.extend(tie.notes,size,32,after,swing),null);
}
