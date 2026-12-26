// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const assert = require('node:assert/strict');
const { runInThisContext } = require('node:vm');

async function test() {
  // CI runs these tests before the generated store exists.
  const { studioVoices } = await import('../scripts/build-studio-voices.mjs');
  runInThisContext(studioVoices());
  require('./studio/fx.js');
  require('./studio/strip.js');
  require('./studio/model.js');
  require('./studio/audio.js');
  require('./studio/midi.js');
  const S = Studio, A = StudioAudio;
  const d = S.project();
  assert.ok(S.valid(d));
  assert.equal(d.tracks.length, 0);
  assert.ok(S.valid(S.demo()));
  const s = d.scenes[0];
  const kit = S.add(d, 'kit');
  for (let i=0;i<199;i++) S.add(d, 'fm');
  const last = d.tracks.at(-1);
  last.source = kit.id;
  last.duck = 65;
  const hits = S.clip(s,kit.id);
  hits.length = 12;
  S.place(hits,S.note(0,36));
  S.place(hits,S.note(3,38));
  assert.equal(S.follow(d,s,last.id,kit.id,0),3);
  assert.deepEqual(S.read(s,last.id).notes.map(n=>n[0]),[0,12,24]);
  const next = S.addScene(d,s);
  S.putBar(next,last.id,0,[S.note(2,49,6)]);
  const selection = new Set([kit.id,last.id]);
  S.move(d.tracks,selection,-1);
  assert.equal(d.tracks[198],last);
  const [copyKit,copyLast] = S.duplicate(d,selection);
  const dup = d.tracks.find(t=>t.id===copyLast);
  assert.equal(dup.source,copyKit);
  S.read(next,copyLast).notes[0][1] = 40;
  assert.equal(S.read(next,last.id).notes[0][1],49);
  S.remove(d,new Set([kit.id]));
  assert.equal(last.source,null);
  assert.equal(last.duck,0);
  assert.equal(dup.source,copyKit);
  assert.equal(S.read(next,copyKit).length,12);
  assert.ok(!s.clips[kit.id] && !next.clips[kit.id]);
  assert.ok(S.valid(S.copy(d)));
  for(const mutate of [
    p=>p.tracks.push(p.tracks[0]), p=>p.tracks[0].source='t9999',
    p=>p.tracks[0].engine='invalid', p=>p.scenes[0].bars=0,
    p=>p.scenes[0].clips[copyLast].notes[0][1]=128,
    p=>p.scenes[0].clips[copyLast].notes.push(p.scenes[0].clips[copyLast].notes[0])
  ]) {
    const p=S.copy(d);mutate(p);
    assert.equal(S.valid(p),false);
  }

  const pcm = Float32Array.from({length:9000},(_,i)=>Math.sin(i/20)*.5);
  const data = S.encode(pcm);
  const decoded = S.decode(data);
  assert.ok(decoded.every((x,i)=>Math.abs(x-pcm[i])<.00002));
  function render(engine, frames) {
    const l = new Float32Array(frames),r = new Float32Array(frames);
    engine.process(l,r);
    for (const samples of [l,r]) {
      assert.ok(samples.every(x=>Number.isFinite(x)&&Math.abs(x)<=1));
    }
    return l;
  }
  let count=0;
  for (const id of Object.keys(S.engines)) {
    const bank = S.spec(id)?.presets;
    for (let i=0;i<(bank?.length||1);i++) {
      const p=S.project(),t=S.add(p,id);
      if (bank) {S.patch(t,id,i);count++}
      if (id==='sample') {
        t.asset='a'+p.next++;p.assets[t.asset]={name:'Example',data};
        t.params.reverse=1;
      }
      t.drive=10;t.echo=19;t.room=30;
      const c=S.clip(p.scenes[0],t.id);
      S.place(c,S.note(0,t.base,3));
      assert.ok(S.valid(p),id+' '+i);
      const engine=new A.Engine(48000);
      engine.command({type:'assets',values:[[t.asset,decoded]]});
      engine.command({type:'load',doc:A.prepare(p)});
      engine.command({type:'play',id:'s1',ticket:2});
      assert.ok(render(engine,7200).some(x=>Math.abs(x)>.00001),id+' '+i+' silent');
      engine.command({type:'stop'});render(engine,480);
      assert.equal(engine.sounding.length,0);
      S.remove(p,new Set([t.id]));
      assert.deepEqual(p.assets,{});
    }
  }
  assert.equal(count,48);

  const live = S.project(), a=live.scenes[0], b=S.addScene(live);
  a.bars=2;
  live.bpm=120;live.swing=25;
  const fm=S.add(live,'fm');
  S.place(S.clip(a,fm.id),S.note(2,60));
  const engine = new A.Engine(48000);
  engine.load(A.prepare(live));
  const play=()=>engine.command({type:'play',id:a.id,ticket:3});
  play();
  engine.command({type:'cue',id:b.id});
  // 3,000 frames per 32nd, 25% swing delays the second 16th by 1,500.
  assert.ok(render(engine,7500).every(x=>x===0));
  assert.ok(render(engine,1500).some(x=>x!==0));
  render(engine,87000);assert.equal(engine.scene.id,a.id);
  render(engine,1);assert.equal(engine.scene.id,b.id);
  assert.equal(engine.queued,null);
  engine.command({type:'quant',value:'end'});
  play();engine.command({type:'cue',id:b.id});
  render(engine,96001);assert.equal(engine.scene.id,a.id);
  render(engine,96000);assert.equal(engine.scene.id,b.id);
  play();engine.command({type:'cue',id:b.id});engine.command({type:'cue',id:null});
  engine.command({type:'mode',value:'loop'});
  render(engine,192001);assert.equal(engine.scene.id,a.id);
  engine.load(A.prepare(d));
  for (const t of d.tracks) engine.command({type:'hear',id:t.id,note:S.note(0,48)});
  assert.equal(engine.sounding.length,A.maxVoices);
  assert.equal(engine.channels.size,201);
  render(engine,400);
  const midi=StudioMidi;
  const session=S.project();
  session.bpm=120;
  const keys=S.add(session,'wire'),drums=S.add(session,'kit');
  const verse=session.scenes[0];
  verse.bars=4;verse.name='Тема';
  S.place(S.clip(verse,keys.id),[2,60,2,107,100,1,-9,118]);
  const ending=S.addScene(session);
  ending.name='Финал';
  S.place(S.clip(ending,drums.id),[0,36,1,101,100,1,5,27]);
  const bytes=await midi.encode(session).arrayBuffer();
  const parsed=midi.parse(bytes,'test.mid');
  assert.equal(parsed.bpm,120);
  assert.deepEqual(parsed.scenes.map(s=>[s.name,s.bars]),[['Тема',4],['Финал',1]]);
  assert.deepEqual(parsed.lanes.map(l=>l.engine),['wire','kit']);
  assert.deepEqual(parsed.lanes[0].notes,[{time:111,p:60,v:107,gate:118}]);
  const roundtrip=midi.convert(parsed);
  assert.equal(roundtrip.collisions,0);
  assert.deepEqual(midi.parse(await midi.encode(roundtrip.d).arrayBuffer()).lanes,parsed.lanes);
  parsed.lanes[0].enabled=false;
  assert.equal(midi.convert(parsed).d.tracks.length,1);
  parsed.lanes[1].notes.push({...parsed.lanes[1].notes[0]});
  assert.equal(midi.convert(parsed).collisions,1);
  assert.throws(()=>midi.parse(bytes.slice(0,-1)));
  // Format 0 with running status, note-on velocity zero, a second channel and text.
  const raw=[0,255,5,1,65,0,144,60,96,0,64,100,60,60,0,0,64,0,
             0,153,36,88,60,36,0,0,255,47,0];
  const single=midi.parse(new Uint8Array([77,84,104,100,0,0,0,6,0,0,0,1,1,224,
    77,84,114,107,0,0,0,raw.length,...raw]));
  assert.deepEqual(single.lanes.map(l=>[l.enabled,l.notes.length]),[[false,2],[false,1]]);
  assert.equal(single.lanes[0].notes[1].gate,60);
  assert.throws(()=>midi.convert(single));

  const chunks=[];
  let ended=false;
  const recorder=new A.Engine(48000,e=>{
    if(e.type==='pcm'){chunks.push(e.bytes);ended=e.done}
  });
  recorder.load(A.prepare(session));
  recorder.command({type:'play',id:verse.id,record:true});
  assert.ok(render(recorder,5550).every(x=>!x));
  assert.ok(render(recorder,11000).some(x=>x));
  recorder.command({type:'stop'});
  assert.ok(ended&&chunks.length===3);
  const wav=new DataView(await A.wav(chunks,48000).arrayBuffer());
  assert.equal(wav.byteLength,44+16550*4);
  assert.equal(wav.getUint32(24,true),48000);
  assert.equal(wav.getUint16(22,true),2);
  assert.equal(wav.getUint32(40,true),wav.byteLength-44);
  console.log('Studio OK: 201 tracks, independent copies, scenes, samples and '+count+' presets');
}
test().catch(e=>{console.error(e);process.exitCode=1});
