// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const assert=require('node:assert/strict');
const {runInThisContext}=require('node:vm');

async function test(){
  const {studioVoices}=await import('../scripts/build-studio-voices.mjs');
  runInThisContext(studioVoices());
  for(const name of ['fx','strip','model','audio','midi'])require('./studio/'+name+'.js');
  const S=Studio,A=StudioAudio,F=StudioFX;
  const render=(e,n)=>{
    const l=new Float32Array(n),r=l.slice();e.process(l,r);
    for(const a of [l,r])assert(a.every(v=>Number.isFinite(v)&&Math.abs(v)<=1));
    return l;
  };
  function start(d,rate=48000){
    const e=new A.Engine(rate);
    e.load(A.prepare(S.copy(d)));return e;
  }
  const power=a=>a.reduce((sum,x)=>sum+x*x,0)/a.length;
  const diff=(a,b)=>power(a.map((x,i)=>x-b[i]));
  for(const id of ['prism','fm4']){
    const d=S.project(),s=d.scenes[0],t=S.add(d,id);
    const clip=S.clip(s,t.id);S.place(clip,S.note(0,55,32));
    assert.equal(S.spec(id).presets.length,10);
    const patch=S.patch(t,id,0),b=S.patch({...t},id,2);
    const previous=JSON.stringify(patch);
    for(const x of [0,.19,.49,.5,.9,1]){
      const mixed=S.blendSound(t,b,x);
      for(const p of S.parameters(id)){
        const a=t.params[p.id],end=b.params[p.id],v=mixed.params[p.id];
        assert(Number.isFinite(v)&&v>=0&&v<=1);
        if(p.values)assert.equal(v,x<.5?a:end);
        else assert(Math.abs(v-(a+(end-a)*x))<1e-9);
      }
    }
    assert.equal(JSON.stringify(t),previous);
    S.saveSound(d,t,'Bank 1');
    const saved=S.copy(t.params);
    assert.throws(()=>S.saveSound(d,t,' Bank 1 '));
    t.params.tone=.13;assert.equal(S.savedIndex(d,t),-1);
    S.useSound(d,t,'u0');assert.equal(S.savedIndex(d,t),0);
    assert.deepEqual(t.params,saved);assert.notEqual(t.params,d.sounds[0].params);
    assert.throws(()=>S.useSound(d,{engine:'chip'},'u0'));
    for(const mutate of [
      p=>delete p.sounds[0].params.tone,
      p=>p.sounds[0].params.tone=1.3,
      p=>p.sounds[0].engine='sample',
      p=>p.sounds.push(p.sounds[0])
    ]){const bad=S.copy(d);mutate(bad);assert(!S.valid(bad))}
    // Exercise every FM graph / table with identical pitch and amplitude.
    const key=id==='fm4'?'algo':'table',renders=[];
    for(let i=0;i<4;i++){
      t.params[key]=i/3;
      const e=start(d);e.command({type:'play',id:s.id});
      const data=render(e,12000);assert(power(data)>.00001);
      for(const prev of renders)assert(diff(data,prev)>.000001,id+' indistinguishable route '+i);
      renders.push(data);
      const voice=e.sounding[0].synth;
      e.command({type:'tempo',bpm:161,swing:0});
      assert.equal(voice.tone.bpm,161);
      assert.equal(voice.tone.velocity,100/127);
      e.command({type:'sound',scene:s.id,id:t.id,params:{...t.params,tone:.06}});
      render(e,1000);assert.equal(voice.p.tone,.06);
    }
    for(const rate of [22050,44100,96000]){
      for(const pitch of [0,127]){
        for(const value of [0,1]){
          t.params=Object.fromEntries(S.parameters(id).map(p=>[p.id,value]));
          t.params.pan=.5;t.params.level=1;clip.notes[0][1]=pitch;
          const e=start(d,rate);e.command({type:'play',id:s.id});render(e,8192);
          e.stop();render(e,1024);assert.equal(e.sounding.length,0);
        }
      }
    }
    // Preview is held only by the pad. A transport start cancels it.
    S.useSound(d,t,'u0');clip.notes[0][1]=55;
    const e=start(d),note=S.note(0,48);
    e.command({type:'touch',id:t.id,note,hold:true});
    render(e,28000);assert.equal(e.sounding.length,1);
    e.command({type:'touch'});render(e,24000);assert.equal(e.sounding.length,0);
    e.command({type:'play',id:s.id});render(e,500);
    e.command({type:'touch',id:t.id,note,hold:true});assert.equal(e.sounding.length,1);
    e.command({type:'touch'});assert(e.sounding[0].gate>500);
  }

  // Scene-only edits never touch the base patch or other scenes. A queued
  // transition resolves overrides before the first note of the next bar.
  const d=S.project(),a=d.scenes[0],t=S.patch(S.add(d,'prism'),'prism',2);
  d.bpm=120;
  S.place(S.clip(a,t.id),S.note(0,60,32));
  const b=S.addScene(d,a),c=S.addScene(d,a);
  const local=S.isolate(b,t);
  S.patch(local,t.engine,4);
  const bc=S.clip(b,t.id);
  bc.lanes={'synth.position':{on:true,smooth:true,points:[[0,10],[16,90]]}};
  assert.equal(S.sound(a,t),t);assert.notEqual(S.sound(b,t).params,t.params);
  assert(S.valid(S.copy(d)));
  const bad=S.copy(d);bad.scenes.find(s=>s.id===b.id).clips[t.id].sound.engine='fm4';assert(!S.valid(bad));
  const e=start(d),ch=e.channels.get(t.id);
  e.command({type:'play',id:a.id});render(e,1);
  e.command({type:'cue',id:b.id});render(e,95999);assert.equal(ch.params.table,t.params.table);
  render(e,1);assert.equal(ch.params.table,local.params.table);
  assert.equal(ch.params.position,.1);assert.equal(e.sounding.at(-1).synth.p.table,local.params.table);
  e.command({type:'sound',scene:b.id,id:t.id,params:{...local.params,tone:.92}});
  e.command({type:'set',track:{...t,gain:60}});
  assert.equal(ch.params.tone,.92);assert(Math.abs(ch.params.position-(.1+.8/48000))<1e-8);
  e.command({type:'cue',id:c.id});render(e,96000);assert.equal(e.scene.id,c.id);
  assert.deepEqual(ch.params,t.params);
  e.stop();e.command({type:'hear',scene:b.id,id:t.id,note:S.note(0,48)});
  assert.equal(ch.params.tone,.92);
  e.command({type:'play',id:a.id});render(e,1);
  assert.deepEqual(ch.params,t.params);
  const dupe=S.addScene(d,b);S.sound(dupe,t).params.tone=.02;
  assert.notEqual(S.sound(b,t).params.tone,.02);
  const [newId]=S.duplicate(d,new Set([t.id]));
  assert.notEqual(b.clips[newId].sound.params,bc.sound.params);
  F.removeSoundLanes(d,t);S.patch(t,'fm4',0);
  assert(!bc.sound&&!bc.lanes&&b.clips[newId].sound);assert(S.valid(d));
  const bytes=await StudioMidi.encode(d).arrayBuffer();
  const parsed=StudioMidi.parse(bytes,'synth.mid');
  assert.equal(parsed.lanes.length,2);assert(parsed.lanes.every(l=>l.notes.length===4));
  console.log('Studio instruments OK: banks, DSP, morph, audition, saved patches and scene transitions');
}
test().catch(e=>{console.error(e);process.exit(1)});
