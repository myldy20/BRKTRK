// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const assert=require('node:assert/strict');
const {runInThisContext}=require('node:vm');

async function test(){
  const {studioVoices}=await import('../scripts/build-studio-voices.mjs');
  runInThisContext(studioVoices());
  for(const file of ['fx','strip','slices','model','duo','riff','pins','ideas','band','audio'])require('./studio/'+file+'.js');
  const S=Studio,D=StudioDuo,P=StudioPins,I=StudioIdeas,B=StudioBand,A=StudioAudio;
  const n=(x,p)=>[x,p,3,110,100,1,7,160];
  const plans=(d,s,opts=D.defaults(d,s),pins=P.create())=>B.settings().map(z=>B.compose(d,s,{...opts,...z},pins));

  // A blank project needs just one pair of instruments for the three scenes.
  {
    const d=S.project(),s=d.scenes[0];s.bars=4;
    const before=S.copy(d),takes=plans(d,s);
    assert.deepEqual(d,before);
    assert.deepEqual(takes[1],B.compose(d,s,{...D.defaults(d,s),...B.settings()[1]}));
    const common=t=>t.proposal.plans.reduce((v,{k,b})=>v+b.filter(x=>k.includes(x)).length,0);
    assert(common(takes[0])>common(takes[1]));
    for(const {proposal:{plans:p}} of takes){
      for(const role of ['k','b']){
        const head=i=>p[i][role].filter(x=>x<16);
        assert.deepEqual(head(2),head(0));
      }
    }
    assert.deepEqual(takes[2].proposal.kit.filter(a=>a[0]<24&&a[1]===38&&a[3]>90).map(a=>a[0]),[16]);
    const draft=takes.map(v=>v.draft),list=B.stage(d,s,draft);
    assert.equal(d.tracks.length,2);assert.equal(d.scenes.length,4);
    assert.deepEqual(s,before.scenes[0]);
    assert.deepEqual(d.scenes.slice(1),list);
    assert(S.valid(d));
    const {kit,bass}=draft[0].ids;
    assert.equal(d.tracks.find(t=>t.id===bass).source,kit);
    list[1].clips[kit].notes[0][3]=1;
    assert.notEqual(draft[1].scene.clips[kit].notes[0][3],1);
    assert.notEqual(list[0].clips[kit].notes[0][3],1);
    const engine=new A.Engine(24000,()=>{});
    engine.load(A.prepare(d));
    engine.command({type:'play',id:list[0].id,bar:0});
    const l=new Float32Array(8192),r=new Float32Array(l.length);
    engine.process(l,r);
    assert(l.every(Number.isFinite)&&l.some(v=>Math.abs(v)>.001));
  }
  // Odd cycle, microtiming, legacy events and silence on separate drum rows.
  {
    const d=S.project(),s=d.scenes[0];s.bars=4;
    const k=S.add(d,'kit'),b=S.add(d,'steel'),g=S.add(d,'phase');b.name='Bass';
    const kc=S.clip(s,k.id),bc=S.clip(s,b.id);
    kc.length=11;kc.notes=[n(0,35),n(1,38),n(4,42)];
    bc.notes=[n(0,28),[1,35,2,71,90,2],n(6,32),n(153,33)];
    S.clip(s,g.id).notes=[n(0,52),n(0,55),n(0,59)];
    const opts=D.defaults(d,s,g.id),pins=P.create(),bar=P.expand(s,k.id,1);
    assert.deepEqual(bar.filter(a=>D.kick(a[1])).map(a=>a[0]),[33,44,55]);
    for(const x of [0,2])P.hold(pins,bc.notes,'part',x);
    P.hold(pins,bar,'kick',32);
    P.hold(pins,bar,'snare',40);
    const before=S.copy(d);
    const takes=plans(d,s,opts,pins);
    for(const v of takes){
      const {kit,bass,plans:p}=v.proposal;
      assert(p[1].k.includes(1));assert(!p[1].k.includes(0));
      assert(p[0].b.includes(1));assert(!p[0].b.includes(2));
      assert.deepEqual(bass.filter(a=>a[0]<4),bc.notes.slice(0,2));
      assert.deepEqual(bass.at(-1),n(153,33));
      assert.deepEqual(P.cell(kit,'kick',32),[n(33,35)]);
      assert.deepEqual(P.cell(kit,'snare',40),[]);
      assert(S.valid(v.draft.doc));
    }
    assert.deepEqual(d,before);
    const next=B.stage(d,s,takes.map(v=>v.draft));
    assert.equal(d.tracks.length,3);assert.deepEqual(s,before.scenes[0]);
    assert(S.valid(d));
    for(const t of next){
      assert.deepEqual(t.clips[g.id],s.clips[g.id]);
      assert.notEqual(t.clips[g.id].notes,s.clips[g.id].notes);
    }
    const fixed=plans(d,s,{...opts,guide:b.id,keep:'bass'});
    for(const v of fixed)assert.deepEqual(v.draft.scene.clips[b.id],bc);
    g.mute=true;assert.notEqual(D.defaults(d,s,g.id).guide,g.id);
    assert.equal(I.context(d,s,b,{source:b.id,key:-1}).harmonic,b);
  }
  // A local idea keeps the pinned 303 articulation and untouched bars.
  {
    const d=S.project(),s=d.scenes[0];s.bars=2;
    const t=S.add(d,'acid'),c=S.clip(s,t.id),pins=P.create();
    c.notes=[n(0,40),n(2,52),n(36,43)];
    const orig=S.copy(c);
    P.hold(pins,c.notes,'part',0);P.hold(pins,c.notes,'part',4);
    for(const variant of [1,2,3]){
      const a=I.compose(d,s,t,{...I.defaults(d,s,t),variant}),raw=S.copy(a.clip);
      const v=I.withPins(a,t,pins);
      assert.deepEqual(P.cell(v.part,'part',0),[n(0,40)]);
      assert.deepEqual(P.cell(v.part,'part',4),[]);
      assert.deepEqual(v.clip.notes.at(-1),n(36,43));
      assert.deepEqual(v.doc.scenes[0].clips[t.id],v.clip);
      assert.deepEqual(c,orig);assert.deepEqual(a.clip,raw);
      assert(S.valid(v.doc));
    }
    for(let x=0;x<64;x+=2)P.hold(pins,[],'part',x);
    for(const v of plans(d,s,{...D.defaults(d,s),keep:''},pins)){
      assert.deepEqual(v.proposal.bass,[]);
      assert(v.proposal.kit.length>0);assert(S.valid(v.draft.doc));
    }
  }
  console.log('Studio band, pinned steps and live scenes passed');
}
test().catch(e=>{console.error(e);process.exitCode=1});
