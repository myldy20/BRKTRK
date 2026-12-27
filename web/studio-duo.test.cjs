// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const assert=require('node:assert/strict');
const {runInThisContext}=require('node:vm');

async function test(){
  const {studioVoices}=await import('../scripts/build-studio-voices.mjs');
  runInThisContext(studioVoices());
  for(const file of ['fx','strip','slices','model','duo','audio','midi'])require('./studio/'+file+'.js');
  const S=Studio,D=StudioDuo,A=StudioAudio;
  const pair=()=>{
    const d=S.project(),s=d.scenes[0];
    const k=S.add(d,'kit'),b=S.add(d,'fm4');b.name='Bass';
    return {d,s,k,b};
  };
  const both=({k,b})=>b.filter(x=>k.includes(x)).length;

  // Same seed, tempo, metre, other settings. Change only the written
  // partner and verify the generated player actually follows the change.
  for(const keep of ['kit','bass']){
    const {d,s,k,b}=pair(),t=keep==='kit'?k:b,other=keep==='kit'?'bass':'kit';
    const part=S.clip(s,t.id);
    const response=[];
    for(const times of [[0,6,12,22],[0,10,19,28]]){
      part.notes=times.map(x=>[x,keep==='kit'?35:38,3,114,100,1,x===0?0:8,154]);
      const o={...D.defaults(d,s),dialogue:0};
      assert.equal(o.keep,keep);
      const old=S.copy(d),p=D.compose(d,s,o);
      assert.deepEqual(p,D.compose(d,s,o));
      const attacks=p[other].filter(n=>other==='bass'||D.kick(n[1]));
      assert(times.every(i=>attacks.some(n=>n[0]===i&&n[6]===(i===0?0:8))));
      response.push(attacks.map(n=>n[0]));
      const draft=D.preview(d,s,o,p);
      assert.deepEqual(d,old);assert.equal(p[keep],null);
      const result=D.apply(d,s,draft,true);
      assert.deepEqual(result.clips[t.id],part);
      assert.deepEqual(s,old.scenes[0]);assert(S.valid(d));d.scenes.pop();
    }
    assert.notDeepEqual(response[0],response[1]);
  }
  {
    // A ubiquitous downbeat has no counterfactual. Another step has
    // positive lift and its neighbour negative lift; never pool the two.
    const {d,s,k,b}=pair();s.bars=4;
    for(let i=0;i<4;i++){
      for(const [t,p] of [[k,36],[b,40]]){
        const c=S.clip(s,t.id);S.place(c,S.note(i*32,p));
        if(i%2)S.place(c,S.note(i*32+6,p));
        if((i%2===0)===(t===k))S.place(c,S.note(i*32+12,p));
      }
    }
    const m=D.profile(d,k.id,b.id);
    assert.equal(m.lift[0],null);assert.equal(m.lift[3],1);assert.equal(m.lift[6],-1);
    assert.equal(m.mean,0);assert.equal(m.count,4);
    s.clips[k.id].length=32;assert.equal(D.profile(d,k.id,b.id).mean,null);
    delete s.clips[k.id];assert.equal(D.profile(d,k.id,b.id).count,0);
  }
  {
    const {d,s,k,b}=pair();s.bars=4;
    const guide=S.add(d,'wire'),chords=S.clip(s,guide.id);
    for(const p of [55,59,64])S.place(chords,S.note(0,p,32));
    for(const p of [53,57,60])S.place(chords,S.note(32,p,32));
    chords.length=64;
    const o=D.defaults(d,s);
    assert.equal(o.guide,guide.id);
    const p=D.compose(d,s,o);assert.equal(p.bass[0][1]%12,4);
    assert.equal(p.bass.find(n=>n[0]===32)[1]%12,5);
    assert.equal(p.bass.find(n=>n[0]===64)[1]%12,4);
    assert(p.kit.some(n=>n[0]>=122&&[41,45,47,48].includes(n[1])));
    assert(!p.bass.some(n=>n[0]>=122));
    // Keep short odd cycles and hidden tails untouched; no literal
    // unfolding of the existing part into project data.
    const c=S.clip(s,b.id);c.length=13;
    c.notes=[[0,33,3,101,100,1,0,125],S.note(6,35),S.note(14,38)];
    S.isolate(s,b);b.source=k.id;b.duck=34;
    const before=S.copy(d),keep={...o,keep:'bass'};
    const proposal=D.compose(d,s,keep),draft=D.preview(d,s,keep,proposal);
    assert.deepEqual(proposal.plans[0].b,[0,6,13,19,26]);
    assert.deepEqual(proposal.plans[1].b,[0,7,13,20,26]);
    assert.deepEqual(d,before);
    const next=D.apply(d,s,draft,true);
    assert.deepEqual(next.clips[b.id],before.scenes[0].clips[b.id]);
    assert.deepEqual(next.clips[guide.id],chords);assert.deepEqual(d.tracks,before.tracks);
    next.clips[b.id].notes[0][1]=42;assert.deepEqual(s,before.scenes[0]);assert(S.valid(d));
    assert.throws(()=>D.compose(d,s,{...keep,kit:guide.id}));
    assert.throws(()=>D.compose(d,s,{...keep,bass:k.id}));
  }
  {
    const d=S.project(),s=d.scenes[0],o=D.defaults(d,s);
    const p=D.compose(d,s,o),draft=D.preview(d,s,o,p);
    assert.equal(d.tracks.length,0);assert(S.valid(draft.doc));assert.equal(d.assets,draft.doc.assets);
    assert.equal(draft.doc.tracks[1].source,draft.doc.tracks[0].id);
    const a=D.apply(d,s,draft,false);
    assert.equal(a,s);assert.equal(d.tracks.length,2);assert.equal(d.scenes.length,1);
    assert(S.valid(S.copy(d)));assert(StudioMidi.encode(d).size>60);
    const engine=new A.Engine(44100);
    engine.load(A.prepare(d));engine.command({type:'mode',value:'loop'});
    engine.command({type:'play',id:s.id,ticket:2});
    const l=new Float32Array(22050),r=l.slice();
    engine.process(l,r);assert(l.every(Number.isFinite)&&l.some(x=>Math.abs(x)>.001));
    assert(engine.sounding.some(x=>x.c.t.engine==='bass'));
    const oldStep=engine.step;
    engine.load(A.prepare(draft.doc));assert(engine.playing);assert.equal(engine.step,oldStep);
    engine.stop();
  }
  {
    const d=S.demo(),s=d.scenes[0];s.bars=8;const o=D.defaults(d,s);
    let unison=0,dialogue=0;
    for(const style of ['half','drive','break'])for(let variant=1;variant<=8;variant++){
      const gen=extra=>D.compose(d,s,{...o,style,variant,...extra});
      for(const plan of gen({dialogue:0}).plans)unison+=both(plan);
      for(const plan of gen({dialogue:100}).plans)dialogue+=both(plan);
      const a=gen({density:0}),b=gen({density:100});
      assert(b.kit.length>a.kit.length&&b.bass.length>a.bass.length);
      assert(b.kit.some(n=>n[0]===(style==='half'?16:8)&&n[1]===38&&n[3]>90));
      const hands=new Map();
      for(const [i,p] of b.kit)if(!D.kick(p))hands.set(i,1+(hands.get(i)||0));
      assert(Math.max(...hands.values())<=2);
      for(let i=1;i<b.bass.length;i++){
        const n=b.bass[i-1],next=b.bass[i];
        assert(n[0]*60+n[6]+n[7]<=next[0]*60+next[6]);
      }
      const draft=D.preview(d,s,o,b);
      assert.deepEqual(draft.scene.clips[o.bass].notes,b.bass);
      assert(S.valid(draft.doc));
    }
    assert(unison>dialogue*2);
    s.bars=64;d.bpm=240;d.swing=45;
    const p=D.compose(d,s,o);assert.equal(p.plans.length,64);assert(S.valid(D.preview(d,s,o,p).doc));
    console.log('Studio rhythm section OK, shared accents at opposite settings',unison,dialogue);
  }
}
test().catch(error=>{console.error(error);process.exitCode=1});
