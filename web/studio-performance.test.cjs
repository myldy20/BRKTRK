// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const assert=require('node:assert/strict');
const {runInThisContext}=require('node:vm');

async function test(){
  const {studioVoices}=await import('../scripts/build-studio-voices.mjs');
  runInThisContext(studioVoices());
  for(const name of ['fx','strip','slices','model','duo','riff','pins','ideas','band','develop','audio'])
    require('./studio/'+name+'.js');
  const S=Studio,F=StudioFX,A=StudioAudio,V=StudioDevelop;
  const close=(x,y)=>assert(Math.abs(x-y)<1e-7,x+' vs '+y);
  const d=S.project(),s=d.scenes[0];
  assert.equal(d.master.mode,'limit');
  delete d.master;assert(S.valid(d));
  for(const field of [{mode:'max'},{release:0},{threshold:NaN},{gain:13},{ceiling:1}])
    assert(!S.valid({...d,master:{...F.master(),...field}}));
  const e=new A.Engine(44100);e.load(A.prepare(d));
  e.master.process(-2,.125);close(e.master.l,-2/3);close(e.master.r,1/9);
  e.master.configure(F.master('off'),true);
  e.master.process(-2,.125);close(e.master.l,-1);close(e.master.r,.125);
  const limit={...F.master(),gain:0,threshold:-12,ceiling:-4,release:60},cap=10**(-4/20);
  for(const sr of [24000,44100,48000,96000]){
    const m=new A.Master(sr);m.configure(limit);
    m.process(2,-1);
    close(m.l,cap);close(m.r,-cap/2);
    assert(m.input===2&&m.cut>.8);
    const held=m.atten;
    m.clearMeter();assert.equal(m.input+m.cut+m.peak,0);
    for(let i=0;i<sr*.007;i++)m.process(.02,-.01);
    close(m.atten,held);
    for(let i=0;i<sr*.5;i++)m.process(.02,-.01);
    assert(m.atten>.999);
    m.configure({...limit,ceiling:-9,gain:12});
    for(let i=0;i<sr*.05;i++){
      m.process(Math.sin(i*.07)*2,Math.sin(i*.13)*3);
      assert(Math.max(Math.abs(m.l),Math.abs(m.r))<=10**(-9/20)+1e-8);
    }
  }
  // Capture the same post-master samples that reached the stereo output.
  const t=S.add(d,'acid'),c=S.clip(s,t.id);
  d.master=limit;
  S.place(c,S.note(0,40,8,124));S.place(c,S.note(5,52,2,72));
  for(const sr of [24000,48000,96000]){
    for(const patch of [6,7,8]){
      S.patch(t,'acid',patch);
      Object.assign(t.params,{resonance:1,drive:1,sweep:1});
      const pcm=[],engine=new A.Engine(sr,m=>{if(m.bytes)pcm.push(Buffer.from(m.bytes))});
      engine.load(A.prepare(d));engine.command({type:'play',id:s.id,record:true});
      engine.command({type:'master',value:{...limit,gain:12}});
      const l=new Float32Array(sr/2),r=l.slice();engine.process(l,r);
      engine.command({type:'stop'});
      const out=Buffer.concat(pcm);assert.equal(out.length,4*l.length);
      assert(l.some(v=>Math.abs(v)>.1));
      for(let i=0;i<l.length;i++){
        assert(Math.max(Math.abs(l[i]),Math.abs(r[i]))<=cap+1e-7);
        assert.equal(out.readInt16LE(i*4),Math.round(l[i]*32767)||0);
        assert.equal(out.readInt16LE(i*4+2),Math.round(r[i]*32767)||0);
      }
    }
  }
  // A legato note keeps the envelope. A fresh attack keeps residual charge
  // even if the preceding voice has fully released and re-entered the pool.
  e.load(A.prepare(d));
  const ch=e.channels.get(t.id),tick=n=>e.process(new Float32Array(n),new Float32Array(n));
  const v=e.hit(ch,S.note(0,35,4,121),4000,false);
  tick(1800);
  const a=v.synth.tone;assert(a.charge>0&&a.envelope<1);
  const last=a.envelope;
  e.hit(ch,S.note(2,47,1,79),700,false);
  assert.equal(ch.mono,v);close(a.envelope,last);
  tick(200);assert(a.current>49&&a.current<124);
  tick(11500);assert(!ch.mono&&ch.acid?.charge>0);
  e.hit(ch,S.note(6,38,2,119),400,false);
  assert(ch.mono.synth.tone.charge>0);close(ch.mono.synth.tone.envelope,1);
  e.stop();assert.equal(ch.acid,null);

  function strip(type,params){
    const t=S.add(S.project(),'kit');t.fx=[];F.add(t,type,params);return new StudioStrip(t,24000);
  }
  const dub=strip('dub',{mix:100,time:50,duck:0,filter:100});
  for(let i=0;i<=18000;i++){
    dub.process(i?0:1,i?0:1,120);
    if(i<9000)close(dub.l,0);
    if(i===9000){assert(dub.l>.1);close(dub.r,0)}
    if(i===18000)assert(dub.r>.1);
  }
  const rep=strip('repeat',{mix:100,slice:0,count:50,tail:100});
  for(let i=0;i<6200;i++){
    rep.process(i===100?.75:0,0,120,i===0?0:-1);
    if(i%1500===100)close(rep.l,i<6000?.75:0);
  }
  rep.clear();rep.process(.5,-.5,120);close(rep.l,.5);close(rep.r,-.5);

  const song=S.project(),verse=song.scenes[0];verse.bars=3;
  assert.equal(V.defaults(song,verse),null);
  const bass=S.add(song,'bass'),gtr=S.add(song,'steel'),kit=S.add(song,'kit'),quiet=S.add(song,'chip');
  quiet.mute=true;
  const clip=S.clip(verse,bass.id);
  clip.notes=[[0,38,3,121,100,1,2,180],[6,41,1,104,100,1,-9,60],[11,38,1,100,100,1],[16,45,4,119,100,1]];
  clip.length=32;clip.notes.push(S.note(128,45));
  for(const [t,n] of [[kit,7],[gtr,13],[quiet,9]]){
    const cut=S.clip(verse,t.id);cut.length=n;
    S.place(cut,S.note(0,36));S.place(cut,S.note(4,42));
  }
  assert(S.valid(song));
  const opt=V.defaults(song,verse),before=S.copy(song);
  assert.equal(opt.source,bass.id);assert.equal(V.defaults(song,verse,gtr.id).source,gtr.id);
  const drafts=V.names.map((_,slot)=>V.compose(song,verse,{...opt,slot}));
  for(const [slot,v] of drafts.entries()){
    assert(S.valid(v.doc));assert.deepEqual(v.scene,V.compose(song,verse,{...opt,slot}).scene);
    assert.deepEqual(v.scene.clips[quiet.id],verse.clips[quiet.id]);
    assert.deepEqual(v.scene.clips[bass.id].notes.at(-1),clip.notes.at(-1));
    assert.deepEqual(v.scene.clips[gtr.id].length,0);
    const fixed=V.compose(song,verse,{...opt,slot,hold:new Set([gtr.id,kit.id])});
    for(const t of [gtr,kit])assert.deepEqual(fixed.scene.clips[t.id],verse.clips[t.id]);
  }
  const line=i=>drafts[i].scene.clips[bass.id].notes;
  assert.deepEqual(line(0).slice(0,3),clip.notes.slice(0,3));
  assert.equal(line(1)[1][0],12);
  assert(!line(2).some(n=>n[0]>=88&&n[0]<96));
  assert.deepEqual(drafts[2].scene.clips[kit.id].notes.filter(n=>n[1]===36).map(n=>n[0]),
    line(2).filter(n=>n[0]<96).map(n=>n[0]));
  assert.deepEqual(song,before);
  const staged=V.stage(song,verse,drafts);
  assert.deepEqual(staged.map(s=>s.name),V.names);assert(S.valid(song));
  staged[0].clips[gtr.id].notes.length=0;
  assert.deepEqual(verse,before.scenes[0]);assert(drafts[0].scene.clips[gtr.id].notes.length);
  verse.bars=1;clip.notes=[S.note(0,42)];
  const sparse=V.defaults(song,verse);
  for(const slot of [0,1,2]){
    const run=variant=>V.compose(song,verse,{...sparse,slot,variant}).scene.clips[bass.id].notes;
    assert.notDeepEqual(run(1),run(2));
  }
  {
    const d=S.project(),s=d.scenes[0],lead=S.add(d,'steel'),bass=S.add(d,'bass'),kit=S.add(d,'kit');
    S.clip(s,lead.id).notes=[S.note(28,45)];
    for(const t of [bass,kit])S.clip(s,t.id).notes=[S.note(0,36)];
    const original=S.copy(s);
    const f=V.defaults(d,s,lead.id);
    f.hold.add(lead.id);
    const all=V.names.map((_,slot)=>V.compose(d,s,{...f,slot}));
    const breakdown=all[2].scene;
    assert.deepEqual(breakdown.clips[lead.id],s.clips[lead.id]);
    assert.deepEqual(breakdown.clips[bass.id].notes,[]);
    V.stage(d,s,all);
    assert(S.valid(d));assert.deepEqual(s,original);
  }
  console.log('Studio master, PCM, 303, rhythmic inserts and riff development PASS');
}
test().catch(e=>{console.error(e);process.exitCode=1});
