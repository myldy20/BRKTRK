// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const assert=require('node:assert/strict');
const {runInThisContext}=require('node:vm');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');

async function test(){
  const {studioVoices}=await import('../scripts/build-studio-voices.mjs');
  runInThisContext(studioVoices());
  for(const f of ['fx','strip','slices','model','duo','riff','ideas','pins','band'])require('./studio/'+f+'.js');
  const S=Studio,C=StudioSlices,D=StudioDuo,I=StudioIdeas;
  const size=1920,tones=[70,750,7200,0];
  const pcm=Float32Array.from({length:size*4},(_,i)=>
    .5*Math.sin(2*Math.PI*tones[Math.floor(i/size)]*(i%size)/C.rate));
  const map=C.make([0,size,2*size,3*size,4*size]);
  assert.deepEqual(map.pads.map((_,i)=>C.analyze(pcm,map,i).role),['kick','snare','hat','ignore']);
  const wide=C.make([0,2*size]);
  assert.equal(C.analyze(pcm,wide,0).role,'kick');
  wide.pads[0].reverse=true;
  assert.equal(C.analyze(pcm,wide,0).role,'snare');
  assert.equal(C.analyze(pcm,wide,0,true).role,'kick');
  wide.cuts[0]=size;
  assert.equal(C.analyze(pcm,wide,0,true).role,'snare');

  const d=S.project(),s=d.scenes[0],t=S.add(d,'sample'),bass=S.add(d,'bass');
  t.asset='a'+d.next++;d.assets[t.asset]={name:'Break',data:S.encode(pcm)};
  C.install(s,t,map,false);
  const clip=s.clips[t.id];
  s.bars=2;clip.length=17;
  clip.notes=[[2,60,2,110,100,1,9,100],[6,61,1,80,100,1],[9,62,1,50,100,1],
    [12,60,1,90,0,1],[15,63,1,90,100,1],[19,60,1,120,100,1]];
  const kicks=()=>D.drumPulses(d,s,t.id,D.kick);
  const positions=()=>kicks().flatMap((row,bar)=>[...row.keys()].map(i=>i+32*bar)).sort((a,b)=>a-b);
  assert.deepEqual(positions(),[2,19,36,53]);
  assert.equal(kicks()[0].get(2).dt,9);
  const options={...D.defaults(d,s),dialogue:0};
  assert.equal(options.kit,t.id);assert.equal(options.keep,'kit');
  const saved=JSON.stringify(d);
  const first=D.compose(d,s,options);
  assert.equal(first.kit,null);
  assert(first.bass.some(n=>n[0]===2&&n[6]===9));
  assert.equal(JSON.stringify(d),saved);
  assert.deepEqual(first,D.compose(d,s,options));
  for(const keep of ['','bass'])assert.throws(()=>D.compose(d,s,{...options,keep}));
  assert.equal(I.defaults(d,s,bass).source,t.id);
  const beforeIdeas=I.compose(d,s,bass,I.defaults(d,s,bass));
  assert(S.valid(beforeIdeas.doc));

  // Edit the assignment without changing either the asset or the notes.
  map.pads[0].role='hat';map.pads[1].role='kick';
  assert.deepEqual(positions(),[6,23,40,57]);
  assert.notDeepEqual(first.bass,D.compose(d,s,options).bass);
  assert.notDeepEqual(beforeIdeas.part,I.compose(d,s,bass,I.defaults(d,s,bass)).part);
  const clone=JSON.parse(JSON.stringify(d));
  assert(S.valid(clone));assert.deepEqual(clone.scenes[0].clips[t.id].slices,map);
  for(const role of ['bogus',['kick'],null]){
    clone.scenes[0].clips[t.id].slices.pads[0].role=role;assert(!S.valid(clone));
  }
  const copy=S.copy(map);C.split(copy,2*size-300);
  assert.equal(copy.pads[1].role,'kick');assert.equal(copy.pads[2].role,undefined);
  // A marker creates a new attack on the left for reverse playback.
  // A second reversal at track level cancels the pad reversal.
  for(const reverse of [false,true])for(const trackReverse of [false,true]){
    const cut=C.make([0,2*size]);
    Object.assign(cut.pads[0],{reverse,role:'kick',level:75,tune:4});
    const prior=S.copy(cut),original=Number(reverse!==trackReverse);
    assert.equal(C.split(cut,size,trackReverse),1);
    assert.deepEqual(cut.pads[original],prior.pads[0]);
    assert.equal(cut.pads[1-original].role,undefined);
    cut.pads[1-original].role='hat';
    C.join(cut,1,trackReverse);
    assert.deepEqual(cut,prior);
  }
  const mixed=C.make([0,size,2*size]);
  Object.assign(mixed.pads[0],{reverse:true,role:'snare'});
  mixed.pads[1].role='kick';
  C.join(mixed,1);
  assert.equal(mixed.pads[0].role,undefined);
  const next=S.addScene(d,s);
  delete next.clips[t.id].slices.pads[0].role;
  next.clips[t.id].slices.pads[1].role='ignore';
  assert.deepEqual([...D.drumPulses(d,next,t.id,D.kick)[0].keys()],[2,19]);
  assert.deepEqual(positions(),[6,23,40,57]);
  map.pads[1].level=0;assert.deepEqual(positions(),[]);map.pads[1].level=100;
  clip.silent=true;assert.equal(D.defaults(d,s).kit,'');delete clip.silent;
  t.mute=true;assert.equal(D.defaults(d,s).kit,'');t.mute=false;

  const kit=S.add(d,'kit');S.clip(s,kit.id).notes=[S.note(0,36)];
  assert.equal(D.defaults(d,s).kit,kit.id);assert.equal(D.defaults(d,s,t.id).kit,t.id);
  const pins=StudioPins.create();
  const slots=StudioBand.settings().map(slot=>StudioBand.compose(d,s,{...options,...slot},pins).draft);
  for(const draft of slots)assert.deepEqual(draft.scene.clips[t.id],clip);
  const staged=StudioBand.stage(d,s,slots);
  staged[0].clips[t.id].slices.pads[0].role='ignore';
  assert.equal(clip.slices.pads[0].role,'hat');assert(S.valid(d));
  // Learn the kick/bass relationship from each scene's pad map independently.
  const statDoc=S.copy(d);
  statDoc.scenes=statDoc.scenes.slice(0,2);
  for(const [i,scene] of statDoc.scenes.entries()){
    scene.bars=2;
    const drums=scene.clips[t.id];
    drums.length=64;drums.notes=[0,6,32,38].map(x=>S.note(x,x%32===0?60:61));
    drums.slices.pads[0].role='kick';
    drums.slices.pads[1].role=i?'kick':'hat';
    S.clip(scene,bass.id).notes=(i?[0,6,32,38]:[0,32]).map(x=>S.note(x,40));
  }
  const stats=D.profile(statDoc,t.id,bass.id);
  assert.equal(stats.count,4);assert.equal(stats.lift[3],1);
  delete clip.slices;assert(!D.drumSource(s,t));
  assert.deepEqual(positions(),[]);
  // Exercise the real two-scene store, with independent absolute pad
  // offsets for B and without modifying a single byte of the source kit.
  const read=path=>JSON.parse(readFileSync(join(__dirname,'breaks',path)));
  const sessions=new Set(read('manifest.json').loops.map(f=>f.session));
  let total=0;
  for(const session of sessions){
    const song=read(session),drums=song.tracks[0];
    song.swing=31;
    const original=JSON.stringify(song);
    for(const scene of song.scenes){
      const opts=D.defaults(song,scene,drums.id),slice=scene.clips[drums.id];
      const kicks=D.drumPulses(song,scene,drums.id,D.kick);
      const count=kicks.reduce((sum,row)=>sum+row.size,0);
      assert(count>0&&count<slice.notes.length,session+' needs distinct kick and non-kick attacks');
      assert(I.canGuide(scene,drums,'bass'));
      assert(!I.canGuide(scene,drums,'kit'));
      const drafts=StudioBand.settings().map(slot=>StudioBand.compose(song,scene,{...opts,...slot}).draft);
      const together=[];
      for(const draft of drafts){
        const low=draft.doc.tracks.find(t=>t.id===draft.ids.bass);
        assert.equal(low.swing,drums.swing);
        assert.equal(draft.ids.kit,drums.id);
        assert.deepEqual(draft.scene.clips[drums.id],slice);
        assert(S.valid(draft.doc));
        const notes=draft.scene.clips[low.id].notes;
        assert(notes.length);
        const matches=notes.filter(n=>kicks[n[0]>>5].has(n[0]%32));
        for(const n of matches)assert.equal(n[6],kicks[n[0]>>5].get(n[0]%32).dt);
        together.push(matches.length);
        total++;
      }
      assert(together[0]>together[1],session+' should distinguish locked and answering bass');
      assert.equal(JSON.stringify(song),original);
    }
  }
  assert.equal(total,48);
  console.log('PASS sliced-break bass · '+total+' arrangements');
}
test().catch(e=>{console.error(e);process.exitCode=1});
