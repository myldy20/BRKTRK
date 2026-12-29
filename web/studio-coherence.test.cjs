// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const assert=require('node:assert/strict');
const {runInThisContext}=require('node:vm');

async function test(){
  const {studioVoices}=await import('../scripts/build-studio-voices.mjs');
  runInThisContext(studioVoices());
  for(const f of ['fx','strip','slices','model','duo','riff','pins','ideas','band','develop','midi'])require('./studio/'+f+'.js');
  const S=Studio,I=StudioIdeas,D=StudioDuo,F=StudioDevelop,B=StudioBand,C=StudioSlices,M=StudioMidi;
  const put=(s,t,x,p)=>S.place(S.clip(s,t.id),S.note(x,p,6,110));
  // Complete triads with a delayed, inverted first chord.
  {
    const d=S.project(),s=d.scenes[0],g=S.add(d,'phase');
    for(const p of [51,55,60])put(s,g,6,p);
    assert.equal(D.harmony(D.pulses(s,g.id),4)[0]%12,0);
    const v=F.compose(d,s,{...F.defaults(d,s,g.id),slot:1,variant:1});
    assert.deepEqual(v.scene.clips[g.id].notes.filter(n=>n[0]===12).map(n=>n[1]),[55,58,63]);
    const kit=S.add(d,'kit'),second=S.add(d,'kit');
    put(s,kit,0,36);
    assert.equal(I.canGuide(s,kit,'kit'),false);
    assert.equal(I.defaults(d,s,second).source,g.id);
  }
  // Folding a high note by an octave must keep its pitch class.
  for(let root=0;root<12;root++){
    const d=S.project(),s=d.scenes[0],g=S.add(d,'phase'),k=S.add(d,'kit');
    s.bars=4;
    for(let bar=0;bar<4;bar++){
      const p=48+root+[0,8,3,10][bar];
      for(const x of [0,12,22])for(const n of [p,p+(bar?4:3),p+7])put(s,g,32*bar+x,n);
      for(const x of [0,6,14,18,26])put(s,k,32*bar+x,36);
    }
    for(const [role,engine] of Object.entries({chip:'chip',lead:'swarm',reply:'fm',acid:'acid'})){
      const t=S.add(d,engine);
      for(const variant of [1,4,9,15]){
        const o={...I.defaults(d,s,t),role,variant,key:root,source:g.id};
        const v=I.compose(d,s,t,o),c=I.context(d,s,t,o);
        assert.ok(v.part.every(n=>c.scale.includes((n[1]+12-root)%12)),role+' in key '+root);
        assert.ok(S.valid(v.doc));
      }
    }
    const voice=d.tracks.find(t=>t.engine==='fm');
    for(let variant=1;variant<=4;variant++){
      const response=I.compose(d,s,voice,{...I.defaults(d,s,voice),role:'reply',source:g.id,key:root,variant});
      for(const n of response.part){
        const at=StudioRiff.at(n,0),until=at+StudioRiff.gate(n);
        assert.ok(s.clips[g.id].notes.every(m=>at>=m[0]*60+360||until<=m[0]*60));
      }
    }
    const mode='дорийский';
    const manual=I.compose(d,s,voice,{...I.defaults(d,s,voice),mode,key:root});
    assert.equal(manual.mode,mode);assert.equal(manual.root,root);
    const group=B.compose(d,s,{...D.defaults(d,s),...B.settings()[1],guide:g.id,mode,tonic:(root+2)%12});
    assert.equal(group.root,(root+2)%12);
    if(!root){
      const o={...F.defaults(d,s,g.id),slot:1};
      const parts=Array.from({length:16},(_,i)=>F.compose(d,s,{...o,variant:i+1}).scene.clips[g.id].notes);
      assert.ok(new Set(parts.map(notes=>JSON.stringify(notes.map(n=>n.slice(0,2))))).size>5);
      assert.ok(parts.every(notes=>notes.every(n=>[0,2,3,5,7,8,10].includes(n[1]%12))));
    }
  }
  {
    const d=S.project(),s=d.scenes[0],g=S.add(d,'steel'),b=S.add(d,'bass');
    put(s,g,0,40);put(s,g,6,42);put(s,g,18,43);put(s,b,0,40);
    for(const preset of [0,7]){
      S.patch(b,'bass',preset);
      const v=F.compose(d,s,F.defaults(d,s,g.id));
      assert.equal(v.scene.clips[b.id].notes[0][1]-I.transpose(b,s),28);
    }
    const copy=S.isolate(s,b);
    copy.params.octave=.5;
    assert.equal(F.compose(d,s,F.defaults(d,s,g.id)).scene.clips[b.id].notes[0][1],28);
  }
  {
    const d=S.project(),s=d.scenes[0],t=S.add(d,'sample');
    d.swing=20;t.swing=0;
    const map=C.make([0,2048,4096]);
    t.asset='a'+d.next++;d.assets[t.asset]={name:'two',data:S.encode(new Float32Array(4096).fill(.2))};
    C.install(s,t,map,false);map.pads[0].role='hat';map.pads[1].role='kick';
    s.clips[t.id].notes=[S.note(0,60),[6,61,2,103,100,1,4,95],[14,61,1,90,0,1]];
    const v=B.compose(d,s,{...D.defaults(d,s),...B.settings()[0]});
    assert.equal(v.draft.doc.tracks.at(-1).swing,0);
    const b=S.add(d,'bass');
    assert.equal(S.follow(d,s,b.id,t.id,0,false,44),1);
    const n=s.clips[b.id].notes[0];
    assert.deepEqual([n[0],n[1],n[6]],[6,44,-20]);
    assert.equal(S.follow(d,s,b.id,t.id,0,true),1);
    assert.equal(S.align(6,-15,0,45),-30);
    assert.equal(S.align(0,-15,0,45),0);
    assert.ok(S.valid(d));
  }
  {
    const d=S.project(),s=d.scenes[0],g=S.add(d,'phase');
    S.clip(s,g.id).notes=[[0,60,1,100,100,1,-21,54],[31,64,6,108,100,1,0,360]];
    S.addScene(d,s);S.addScene(d,s);
    assert.equal(new Set(d.scenes.map(sc=>sc.name)).size,3);
    const round=M.parse(await M.encode(d).arrayBuffer());
    assert.deepEqual(round.scenes.map(sc=>sc.bars),[1,1,1]);
    assert.deepEqual(round.lanes[0].notes.map(n=>[n.time,n.gate]),[[0,54],[1860,60],[1920,54],[3780,60],[3840,54],[5700,60]]);
  }
  console.log('Studio pitch, section voicing, sample timing and interchange passed');
}
test().catch(err=>{console.error(err);process.exitCode=1});
