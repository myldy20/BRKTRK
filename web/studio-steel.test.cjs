// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const assert=require('node:assert/strict');
const {runInThisContext}=require('node:vm');

async function test(){
  const {studioVoices}=await import('../scripts/build-studio-voices.mjs');
  runInThisContext(studioVoices());
  for(const id of ['fx','strip','slices','model','audio','midi'])require('./studio/'+id+'.js');
  const S=Studio,A=StudioAudio,F=StudioFX;
  function start(d,rate=48000){
    assert(S.valid(d));
    const e=new A.Engine(rate);
    e.load(A.prepare(S.copy(d)));
    return e;
  }
  function render(e,n){
    const left=new Float32Array(n),right=new Float32Array(n);
    e.process(left,right);
    for(const side of [left,right])assert(side.every(v=>Number.isFinite(v)&&Math.abs(v)<=1));
    return left;
  }
  function play(d,n=4800,rate){
    const e=start(d,rate);
    e.command({type:'play',id:d.scenes[0].id});
    const data=render(e,n);
    e.stop();render(e,1024);assert.equal(e.sounding.length,0);
    return data;
  }
  const power=x=>x.reduce((sum,v)=>sum+v*v,0)/x.length;
  const diff=(a,b)=>power(a.map((v,i)=>v-b[i]));
  const d=S.project(),s=d.scenes[0],t=S.add(d,'steel'),clip=S.clip(s,t.id);
  t.fx=[];d.bpm=120;
  const n=[0,40,2,100,100,1,0,106];
  S.place(clip,n);
  // Exact imported gates drive damping. Only the duration changes here.
  t.params.mute=0;t.params.auto=1;
  const short=play(d);
  n[7]=405;
  const long=play(d);
  assert(power(short.slice(3100))<power(long.slice(3100))*.46);
  assert.deepEqual(long,play(d));
  t.params.auto=0;n[7]=106;assert.deepEqual(long,play(d));
  n[7]=405;
  for(const rate of [22050,44100,48000,96000]){
    for(const pitch of [0,127]){
      for(const edge of [0,1]){
        const extreme=S.copy(d),track=extreme.tracks[0];
        for(const p of S.parameters('steel'))track.params[p.id]=edge;
        track.params.level=1;track.params.pan=.5;
        extreme.scenes[0].clips[t.id].notes[0][1]=pitch;
        play(extreme,4096,rate);
      }
    }
    // Estimate period of a sustained low string by correlation.
    const single=S.copy(d);
    Object.assign(single.tracks[0].params,{double:0,scatter:0,ring:1});
    const data=play(single,Math.floor(rate*.35),rate);
    const period=rate/(440*2**((40-69)/12));
    let best=Infinity,lag;
    for(let j=Math.floor(period*.9);j<=Math.ceil(period*1.1);j++){
      let p=0;
      for(let i=Math.floor(rate*.15);i<data.length;i++)p+=(data[i]-data[i-j])**2;
      if(p<best){best=p;lag=j}
    }
    assert(Math.abs(lag/period-1)<.01);
  }
  // Shared amp after a chord, with independent scene gain and clean bypass.
  S.place(clip,[0,47,5,104,100,1,7,270]);
  const dry=play(d);
  F.add(t,'amp',{gain:27});
  clip.lanes={'u1.gain':{on:true,smooth:true,points:[[0,88]]}};
  const wet=play(d);
  assert(diff(wet,dry)>.001);
  t.fxOff=true;assert.deepEqual(play(d),dry);t.fxOff=false;
  const other=S.addScene(d),e=start(d);
  const gain=()=>e.channels.get(t.id).strip.slots.get('u1').values.gain;
  const audition=id=>e.command({type:'hear',scene:id,id:t.id,note:n});
  audition(s.id);assert.equal(gain(),88);
  audition(other.id);assert.equal(gain(),27);
  e.command({type:'play',id:s.id});render(e,50);assert.equal(gain(),88);
  e.command({type:'lanes',scene:s.id,id:t.id,length:32,
    list:[{key:'u1.gain',points:[[0,64]],smooth:true}]});
  assert.equal(gain(),64);assert.equal(t.fx[0].params.gain,27);
  e.command({type:'cue',id:other.id});render(e,96000);assert.equal(gain(),27);
  // Old kit documents, local patches and saved sounds lack a selector.
  const k=S.project(),kit=S.add(k,'kit'),a=k.scenes[0],part=S.clip(a,kit.id);
  S.place(part,S.note(0,38));
  const electro=play(k);
  S.saveSound(k,kit,'Legacy');
  const sound=S.isolate(a,kit);
  for(const patch of [kit,sound,k.sounds[0]])delete patch.params.shell;
  assert.deepEqual(play(k),electro);
  assert.equal(S.savedIndex(k,kit),0);
  const invalid=S.copy(k);invalid.tracks[0].params.shell=null;assert(!S.valid(invalid));
  sound.params.shell=1;
  assert(diff(play(k),electro)>.001);
  assert.equal(S.blendSound(kit,sound,.25).params.shell,0);
  for(const pitch of Object.keys(S.kit)){
    part.notes[0][1]=+pitch;
    assert(power(play(k,4096,22050))>1e-7);
  }
  part.notes=[S.note(0,46),S.note(1,42)];
  const live=start(k);
  live.command({type:'play',id:a.id});render(live,3600);
  assert.deepEqual(live.sounding.map(v=>v.pitch),[42]);
  assert(live.channels.get(kit.id).pool.length);
  // SMF exchange keeps the strum offset and recognises electric bass.
  const bass=S.patch(S.add(d,'steel'),'steel',5);
  S.place(S.clip(s,bass.id),S.note(0,28));
  const beats=S.add(d,'kit');beats.name='Keys';
  S.place(S.clip(s,beats.id),S.note(0,54));
  const parsed=StudioMidi.parse(await StudioMidi.encode(d).arrayBuffer());
  assert.deepEqual(parsed.lanes.map(l=>l.engine),['steel','steel','kit']);
  assert.equal(parsed.lanes[1].program,34);
  assert.deepEqual(parsed.lanes[0].notes[1],{time:7,p:47,v:104,gate:270});
  parsed.lanes[0].program=30;
  const imp=StudioMidi.convert(parsed).d;
  assert.equal(imp.tracks[0].fx.at(-1).type,'amp');
  assert.equal(imp.tracks[1].preset,5);
}
test().catch(err=>{console.error(err);process.exitCode=1});
