// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const assert=require('node:assert/strict');
const {runInThisContext}=require('node:vm');

async function test(){
  const {studioVoices}=await import('../scripts/build-studio-voices.mjs');
  runInThisContext(studioVoices());
  for(const f of ['fx','strip','slices','model','duo','riff','pins','ideas','band','develop','audio'])
    require('./studio/'+f+'.js');
  const S=Studio,I=StudioIdeas,D=StudioDuo,P=StudioPins,B=StudioBand,F=StudioDevelop,C=StudioSlices,A=StudioAudio;
  const d=S.project(),s=d.scenes[0],g=S.add(d,'steel');
  s.bars=4;
  for(let bar=0;bar<4;bar++)for(const x of [0,6,10,14,16,22,26]){
    const p=38+(x>15?[0,5,3,7][bar]:0);
    for(const n of [p,p+7])S.place(S.clip(s,g.id),S.note(bar*32+x,n,2,110));
  }
  const original=S.copy(d);
  const o={...D.defaults(d,s,g.id),...B.settings()[1],variant:3,guide:g.id};
  const v=B.compose(d,s,o),pins=P.create(),{ids}=v.draft;
  P.hold(pins,P.expand(v.draft.scene,ids.bass,0),'part',0);
  P.hold(pins,[],'kick',12);
  const draft=B.withPins(v.draft,o,pins);
  const {scene,project,settings:f}=F.fromPair(d,draft,o,pins);
  assert.equal(f.source,g.id);
  f.bar=2;
  const history=F.choices(project,scene,f);
  const first=F.choose(project,scene,f,history);
  const second=F.choose(project,scene,f,history,1);
  assert.notEqual(F.signature(first.scene,f),F.signature(second.scene,f));
  assert.deepEqual(first,F.choose(project,scene,f,history,-1));
  assert.deepEqual(second,F.choose(project,scene,f,history,1));
  f.variant=history.seeds[history.index];
  const middle=F.compose(project,scene,{...f,slot:1,lockHead:true,space:true});
  const list=F.sequence(project,scene,f,second,middle,true);
  assert.deepEqual(d,original);
  assert.equal(F.sequence(project,scene,f,second,middle).length,3);
  const added=F.stage(d,s,list);
  assert.deepEqual(added.map(v=>v.name),['Тема','Припев','Бридж','Возврат']);
  assert.deepEqual(added[0].clips,draft.scene.clips);
  assert.equal(added[1].motif.take,"B · 3");
  assert.deepEqual(d.scenes[0],original.scenes[0]);
  assert.equal(d.tracks.length,3);
  assert.ok(S.valid(d));
  for(const a of added){
    assert.deepEqual(P.cell(a.clips[ids.bass].notes,'part',0),pins.part.get(0));
    assert.deepEqual(P.cell(a.clips[ids.kit].notes,'kick',12),[]);
  }
  for(const t of d.tracks){
    const prefix=a=>a.clips[t.id].notes.filter(n=>n[0]<112);
    assert.deepEqual(prefix(added[1]),prefix(added[3]));
  }
  assert.notDeepEqual(added[1].clips,added[3].clips);
  const head=a=>a.filter(n=>n[0]<16);
  assert.deepEqual(head(added[2].clips[g.id].notes),head(added[2].motif.notes));
  // Source deletion, save/reopen, then development from a different scene.
  d.scenes.splice(0,2);
  const reopened=JSON.parse(JSON.stringify(d)),bridge=reopened.scenes[1];
  const again=F.defaults(reopened,bridge);
  assert.equal(again.theme,'saved');assert.equal(again.bar,2);
  assert.deepEqual(F.motif(reopened,bridge,again),added[1].motif);
  assert.ok(S.valid(F.compose(reopened,bridge,again).doc));
  const other=F.motif(reopened,bridge,{...again,theme:added[1].id,bar:1});
  assert.equal(other.name,'Припев');assert.equal(other.bar,1);
  assert.ok(other.notes.every(n=>n[0]<32));
  bridge.motif.notes[0][0]=32;
  assert.ok(!S.valid(reopened));
  S.remove(reopened,new Set([g.id]));
  assert.ok(S.valid(reopened)&&!bridge.motif);

  // Exhaustion is not a "new" version. Back/forward must restore the
  // exact take, even when candidate seeds were skipped.
  {
    const d=S.project(),s=d.scenes[0],g=S.add(d,'fm');
    S.place(S.clip(s,g.id),S.note(0,50));
    const f=F.defaults(d,s),h=F.choices(d,s,f),heard=new Set();
    for(let i=0;i<60;i++){
      const v=F.choose(d,s,f,h,i?1:0);
      if(!v)break;
      const key=F.signature(v.scene,f);
      assert.ok(!heard.has(key));heard.add(key);
    }
    assert.ok(heard.size&&h.exhausted);
    const index=h.index;
    assert.equal(F.choose(d,s,f,h,1),null);assert.equal(h.index,index);
    const opts={...D.defaults(d,s),...B.settings()[0]},pins=P.create();
    const a=B.compose(d,s,opts,pins),history=B.history(a,opts,pins);
    const next=B.move(d,s,opts,pins,history,1);
    assert.notEqual(next.v,a);
    assert.equal(B.move(d,s,opts,pins,history,-1).v,a);
    assert.equal(B.move(d,s,opts,pins,history,1).v,next.v);
    for(let x=0;x<32;x+=2)for(const key of ['part',...P.drums])P.hold(pins,[],key,x);
    const locked=B.history(a,opts,pins);
    assert.equal(B.move(d,s,opts,pins,locked,1).v,a);
    assert.ok(locked.stale&&locked.items.length===1);
  }
  // Odd attacks come from the reference. Grid mode can opt out.
  {
    const d=S.project(),s=d.scenes[0],g=S.add(d,'steel'),t=S.add(d,'fm');
    g.swing=18;t.swing=9;
    for(const x of [1,7,17,23,27])S.place(S.clip(s,g.id),[x,38,1,110,100,1,7,52]);
    for(const role of ['lead','keys','chip','riff','acid','reply']){
      const o={...I.defaults(d,s,t),role};
      const part=I.compose(d,s,t,o).part;
      const odd=part.filter(n=>n[0]&1);
      assert.ok(odd.length,role);
      for(const [x,,,,,,dt] of odd){
        if(role==='reply')assert.ok(!s.clips[g.id].notes.some(n=>n[0]===x));
        else{
          assert.ok(s.clips[g.id].notes.some(n=>n[0]===x));
          assert.ok(dt>=S.align(x,7,18,9));
        }
      }
      assert.ok(I.compose(d,s,t,{...o,feel:'grid'}).part.every(n=>!(n[0]&1)));
    }
    for(const n of s.clips[g.id].notes)n[0]--;
    assert.ok(I.compose(d,s,t,I.defaults(d,s,t)).part.every(n=>!(n[0]&1)));
  }
  // Two consumers of a single muted break may select different clocks.
  {
    const d=S.project(),s=d.scenes[0],kit=S.add(d,'sample'),all=S.add(d,'bass'),low=S.add(d,'fm');
    const pcm=Float32Array.from({length:3840},(_,i)=>.5*Math.sin(2*Math.PI*(i<1920?70:750)*i/C.rate));
    kit.asset='a'+d.next++;d.assets[kit.asset]={name:'Hit',data:S.encode(pcm)};
    C.install(s,kit,C.make([0,1920,3840]),false);
    const c=s.clips[kit.id];
    c.notes=[S.note(1,60),S.note(7,61)];
    for(const t of [all,low]){t.source=kit.id;t.duck=85;S.place(S.clip(s,t.id),S.note(0,42,24))}
    low.duckKick=true;d.bpm=120;
    const detector=()=>{
      const e=new A.Engine(48000);
      e.load(A.prepare(d));e.command({type:'play',id:s.id});
      return e;
    };
    const clock=(e,t)=>e.channels.get(t.id).source.last;
    const run=e=>e.process(new Float32Array(23000),new Float32Array(23000));
    assert.ok(S.valid(d));
    assert.deepEqual([...D.drumPulses(d,s,kit.id,D.kick)[0].keys()],[1]);
    kit.mute=true;
    assert.ok(C.capture(d,s,low,0).pcm.some(x=>x!==0));
    const e=detector();run(e);
    assert.equal(clock(e,all),21000);assert.equal(clock(e,low),3000);
    assert.ok(e.channels.get(low.id).reduction>e.channels.get(all.id).reduction);
    e.command({type:'stop'});assert.ok(clock(e,low)<0);
    c.slices.pads[0].role='ignore';c.slices.pads[1].role='kick';kit.mute=false;
    assert.deepEqual([...D.drumPulses(d,s,kit.id,D.kick)[0].keys()],[7]);
    assert.deepEqual([...I.context(d,s,low,{source:kit.id,key:-1,role:'lead'}).rhythm[0].keys()],[7]);
    kit.mute=true;
    const next=detector();run(next);
    assert.equal(clock(next,low),21000);
    c.slices.pads[1].level=0;
    const silent=detector();run(silent);
    assert.ok(clock(silent,low)<0);
    low.duckKick='yes';assert.ok(!S.valid(d));
  }
  console.log('Studio arrangement, motif recall, pinned variations, timing and split triggers passed');
}
test().catch(err=>{console.error(err);process.exitCode=1});
