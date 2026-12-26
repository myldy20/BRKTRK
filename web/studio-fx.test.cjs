// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const assert=require('node:assert/strict');
const {runInThisContext}=require('node:vm');

async function run(){
  const {studioVoices}=await import('../scripts/build-studio-voices.mjs');
  runInThisContext(studioVoices());
  for(const name of ['fx','strip','model','audio'])require('./studio/'+name+'.js');
  const S=Studio,F=StudioFX,A=StudioAudio;
  const lane=(points,smooth=true)=>({on:true,points,smooth});
  const d=S.project(),t=S.patch(S.add(d,'bass'),'bass',1),s=d.scenes[0];
  d.bpm=120;
  const c=S.clip(s,t.id);S.place(c,S.note(0,45,32,115));
  const rate=48000,span=3000;
  function start(doc){
    const eng=new A.Engine(rate);
    eng.command({type:'load',doc:A.prepare(S.copy(doc))});
    eng.command({type:'play',id:doc.scenes[0].id,ticket:7});return eng;
  }
  function render(e,n=12000){
    const l=new Float32Array(n),r=new Float32Array(n);
    e.process(l,r);
    assert.ok(l.every(x=>Number.isFinite(x)&&Math.abs(x)<=1));
    assert.ok(r.every(x=>Number.isFinite(x)&&Math.abs(x)<=1));
    return l;
  }
  const power=a=>a.reduce((k,x)=>k+x*x,0)/a.length;
  const diff=(a,b)=>power(a.map((x,i)=>x-b[i]));

  // The legacy cut and drive become virtual inserts until the first edit.
  t.cut=57;t.drive=64;
  const legacy=render(start(d));
  assert.ok(!t.fx);t.fx=F.units(t);
  assert.deepEqual(legacy,render(start(d)));
  t.fx.reverse();
  assert.ok(diff(legacy,render(start(d)))>1e-8);
  t.fx=[];
  const dry=render(start(d));
  for(const [key,def] of Object.entries(F.types)){
    t.fx=[];const unit=F.add(t,key);
    if(key==='eq')unit.params.low=80;
    if(key==='low')unit.params.freq=28;
    if(key==='comp')unit.params.threshold=30;
    assert.ok(S.valid(d),key);
    assert.ok(diff(dry,render(start(d)))>1e-10,'Silent control '+key);
    unit.on=false;
    assert.deepEqual(render(start(d)),dry,'Bypass '+key);
    unit.on=true;t.fxOff=true;
    assert.deepEqual(render(start(d)),dry,'Chain bypass '+key);
    t.fxOff=false;
    for(const v of [0,100]){
      for(const k of Object.keys(def.params))unit.params[k]=v;
      render(start(d),4096);
    }
  }

  t.fx=[];F.add(t,'low',{freq:45});F.add(t,'chorus');
  c.lanes={'u1.freq':lane([[0,35],[6,95],[18,5]]),'synth.tone':lane([[0,14],[4,80]]),
    pan:lane([[0,100],[4,-100]],false)};
  c.length=12;
  const next=S.addScene(d);S.place(S.clip(next,t.id),S.note(0,36,20));
  assert.ok(S.valid(d));
  const live=start(d);
  const channel=live.channels.get(t.id);
  render(live,span*3+1);
  assert.equal(channel.strip.slots.get('u1').values.freq,65);
  assert.equal(channel.strip.values.pan,100);
  assert.ok(Math.abs(channel.params.tone-.635)<1e-6);
  const held=live.sounding.find(v=>v.c===channel);
  assert.ok(held&&Math.abs(held.synth.targets[channel.index.tone-1]-.635)<1e-6);
  render(live,span*5);
  assert.equal(channel.strip.values.pan,-100);
  assert.equal(channel.strip.slots.get('u1').values.freq,95,'hidden points must not affect a shorter cycle');
  render(live,span*4);
  assert.equal(channel.strip.values.pan,100,'independent clip cycle');
  live.command({type:'cue',id:next.id});
  render(live,span*20);
  assert.equal(live.scene.id,next.id);
  assert.equal(channel.strip.values.pan,t.pan);
  assert.equal(channel.strip.slots.get('u1').values.freq,45);
  assert.equal(channel.params.tone,t.params.tone);
  assert.deepEqual(channel.t,t,'runtime curves cannot mutate the saved patch');
  const [twin]=S.duplicate(d,new Set([t.id]));
  S.read(s,twin).lanes.pan.points[0][1]=0;
  assert.equal(c.lanes.pan.points[0][1],100);
  F.remove(d,t,new Set(['u1']));
  assert.ok(!c.lanes['u1.freq']&&S.read(s,twin).lanes['u1.freq']);
  F.removeSoundLanes(d,t);
  assert.deepEqual(Object.keys(c.lanes),['pan']);
  assert.ok(S.valid(d));
  const bad=[
    p=>p.tracks[0].fx.push(p.tracks[0].fx[0]),
    p=>p.tracks[0].fx[0].params.mix=901,
    p=>p.tracks[0].fx[0].type='unknown',
    p=>p.tracks[0].duckMode='bad',
    p=>p.scenes[0].clips[t.id].lanes.pan.points.reverse(),
    p=>p.scenes[0].clips[t.id].lanes.pan.points[1][1]=-101,
    p=>p.scenes[0].clips[t.id].lanes['u1.freq']=lane([[0,22]]),
    p=>p.scenes[0].clips[t.id].lanes['synth.shape']=lane([[0,22]])
  ];
  for(const edit of bad){const doc=S.copy(d);edit(doc);assert.equal(S.valid(doc),false,String(edit))}

  // Compare the same loud kick on two bands. Muting the trigger must
  // leave the detector working, without adding a voice to the mix.
  function duck(mode,pitch,strength=127,gap=8){
    const p=S.project(),kick=S.add(p,'kit'),tone=S.add(p,'fm'),scene=p.scenes[0];
    p.bpm=120;kick.mute=true;tone.fx=[];
    Object.assign(tone,{duckMode:mode,duck:90,release:300,source:kick.id});
    tone.params.index=0;tone.params.attack=0;
    S.place(S.clip(scene,tone.id),S.note(0,pitch,32));
    for(const x of [8-gap,8])S.place(S.clip(scene,kick.id),S.note(x,36,2,strength));
    const eng=start(p);render(eng,span*8+900);
    assert.ok(eng.sounding.every(v=>v.c.t.id===tone.id));
    const audio=render(eng,1400);
    return {power:power(audio),gain:eng.channels.get(tone.id).reduction};
  }
  assert.ok(duck('low',96).power>duck('auto',96).power*2);
  assert.ok(duck('low',96).power>duck('low',28).power*2);
  assert.ok(duck('auto',48,45).gain>duck('auto',48).gain);
  assert.ok(duck('auto',48,127,2).gain>duck('auto',48,127,8).gain);
  assert.equal(duck('fixed',48,40).gain,duck('fixed',48,125).gain);
  console.log('Studio FX OK: signal, bypass, live lanes, adaptive sidechain, round trips');
}
run().catch(e=>{console.error(e);process.exitCode=1});
