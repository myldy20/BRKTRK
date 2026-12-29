// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const read=file=>fs.readFileSync(__dirname+'/'+file,'utf8');

async function test(){
  const {studioVoices}=await import('../scripts/build-studio-voices.mjs');
  require('node:vm').runInThisContext(studioVoices());
  for(const name of ['fx','strip','slices','model','audio','midi','songs'])require('./studio/'+name+'.js');
  const {list,create}=StudioSongs;
  const sw=read('sw.js');
  assert.equal(new Set(list.map(m=>m.id)).size,list.length);
  assert.equal(create().name,'Сухой контакт');
  assert.equal(list.length,7);
  assert.throws(()=>create(list.find(m=>m.id==='traffic'),Studio.project()));
  for(const file of ['studio/songs.js','studio/songs-ui.js']){
    assert.ok(read('studio.html').includes('./'+file));
    assert.ok(sw.includes('"./'+file+'"'));
  }
  for(const m of list){
    if(m.bank)assert.ok(sw.includes('"'+m.bank+'"'));
    const bank=m.bank&&JSON.parse(read(m.bank));
    const doc=create(m,bank),before=Studio.copy(doc);
    assert.equal(doc.bpm,m.bpm);
    assert.equal(doc.name,m.name);
    assert.ok(Studio.valid(before));
    const bars=doc.scenes.reduce((n,s)=>n+s.bars,0);
    if(m.id==='groove')assert.deepEqual(doc,Studio.demo());
    else {
      assert.ok(bars>=20&&doc.scenes.length>=4);
      assert.ok(doc.tracks.every(t=>doc.scenes.some(s=>s.clips[t.id]?.notes.length)));
    }
    const mid=StudioMidi.parse(await StudioMidi.encode(doc).arrayBuffer());
    assert.equal(mid.bars,bars);
    assert.deepEqual(mid.scenes.map(s=>s.name),doc.scenes.map(s=>s.name));
    const player=new StudioAudio.Engine(24000);
    player.command({type:'assets',values:Object.entries(doc.assets).map(([id,a])=>[id,Studio.decode(a.data)])});
    player.load(StudioAudio.prepare(doc));
    for(const s of doc.scenes){
      for(const [id,c] of Object.entries(s.clips)){
        let prev=-1;
        for(const [x,p] of c.notes){
          assert.ok(x<Math.min(Studio.cycle(s,id),s.bars*32),'hidden tail in '+s.name);
          assert.ok(x*128+p>prev);
          prev=x*128+p;
        }
      }
      // Real voice constructors, clip automation and sampler playback.
      player.command({type:'play',id:s.id,bar:0,ticket:1});
      const l=new Float32Array(6000),r=new Float32Array(l.length);
      player.process(l,r);
      for(const ch of [l,r]){
        assert.ok(ch.every(v=>Number.isFinite(v)&&Math.abs(v)<=.892));
        assert.ok(ch.some(v=>Math.abs(v)>.002),m.name+' / '+s.name);
      }
    }
    doc.tracks[0].gain=0;
    Object.values(doc.scenes[0].clips)[0].notes.length=0;
    assert.deepEqual(create(m,bank),before,'a demo must reopen in its original state');
  }
  console.log('Studio songbook PASS');
}
test().catch(e=>{console.error(e);process.exitCode=1});
