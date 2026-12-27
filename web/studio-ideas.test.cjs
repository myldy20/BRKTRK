// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const assert=require('node:assert/strict');
const {runInThisContext}=require('node:vm');

async function test(){
  const {studioVoices}=await import('../scripts/build-studio-voices.mjs');
  runInThisContext(studioVoices());
  for(const f of ['fx','strip','slices','model','duo','riff','ideas','midi','audio'])require('./studio/'+f+'.js');
  const S=Studio,A=StudioAudio,R=StudioRiff,I=StudioIdeas;
  const render=(e,length)=>{
    const l=new Float32Array(length),r=new Float32Array(length);
    e.process(l,r);
    for(const a of [l,r])assert.ok(a.every(n=>Number.isFinite(n)&&Math.abs(n)<=1));
    return l;
  };
  const pcm=Float32Array.from({length:4800},(_,i)=>Math.sin(i/13)*.6);
  const make=id=>{
    const d=S.project(),s=d.scenes[0],t=S.add(d,id);
    if(S.spec(id))S.patch(t,id,0);
    if(id==='sample'){t.asset='a'+d.next++;d.assets[t.asset]={data:S.encode(pcm),name:'pulse'}}
    return {d,s,t,c:S.clip(s,t.id)};
  };
  const run=(doc,t)=>{
    const e=new A.Engine(24000);
    if(t.asset)e.command({type:'assets',values:[[t.asset,pcm]]});
    e.load(A.prepare(doc));e.command({type:'play',id:doc.scenes[0].id});
    return e;
  };
  const onsets=part=>[...R.attacks(part).keys()];
  for(const id of [...Object.keys(S.engines),'chop']){
    const {d,s,t,c}=make(id==='chop'?'sample':id);
    if(id==='chop')c.slices=StudioSlices.make([0,1200,2400,3600,4800]);
    const before=structuredClone(d);
    const o=I.defaults(d,s,t);
    const variants=new Set();
    const original=I.compose(d,s,t,o);
    for(let variant=1;variant<=16;variant++){
      const v=I.compose(d,s,t,{...o,variant});
      assert.ok(v.part.length&&S.valid(v.doc),id+' '+variant);
      if(variant===1)assert.deepEqual(v,original);
      variants.add(JSON.stringify(v.part.map(n=>n.slice(0,2))));
      if(id==='acid'){
        assert.ok(v.part.some((n,i)=>R.slide(n,v.part[i+1],v.swing)));
        assert.ok(v.part.some(n=>n[3]>=110)&&v.part.some(n=>n[3]<104));
      }
      if(id==='chop')assert.ok(v.part.every(n=>n[1]>=60&&n[1]<=63));
    }
    assert.ok(variants.size>=5,id+' default proposals only vary in velocity');
    const e=run(original.doc,t);
    assert.ok(render(e,49000).some(x=>Math.abs(x)>.0001),id+' silent');
    const locked=I.compose(d,s,t,{...o,variant:19,lock:'pulse'},original.part);
    assert.deepEqual(onsets(locked.part),onsets(original.part));
    const reply=I.compose(d,s,t,{...o,variant:7,lock:'call'},original.part);
    const call=n=>n[0]<16;
    if(original.part.some(call))assert.deepEqual(reply.part.filter(call),original.part.filter(call));
    const pitches=I.compose(d,s,t,{...o,variant:23,lock:'pitch'},original.part);
    const prev=[...R.attacks(original.part).values()];
    for(const [j,g] of [...R.attacks(pitches.part).values()].entries()){
      assert.deepEqual(g.map(n=>n[1]),prev[j%prev.length].map(n=>n[1]));
    }
    assert.ok(S.valid(locked.doc)&&S.valid(pitches.doc));
    assert.deepEqual(d,before,'preview edited '+id);
  }

  // Inversions of an extended chord must not collapse an octave onto
  // an existing pitch. A duplicate pitch would make the saved file invalid.
  {
    const d=S.demo(),s=d.scenes[0],t=S.add(d,'steel');s.bars=4;d.swing=45;
    S.clip(s,t.id).length=123;
    for(const role of ['pad','keys'])for(let variant=1;variant<=32;variant++){
      const o={...I.defaults(d,s,t),role,variant,density:100,movement:75};
      assert.ok(S.valid(I.compose(d,s,t,o).doc));
    }
  }

  // A captured chord preserves individual string attacks and legacy gates.
  {
    const {d,s,t,c}=make('steel');
    const group=[[4,41,3,96,100,1,-9,156],[4,48,2,90,100,1,9,104],S.note(4,53,2)];
    c.notes=structuredClone(group);
    const pads=t.riffPads=R.bank(s,t);
    R.place(c,8,pads[0]);
    assert.equal(R.exact(group),R.exact(R.group(c.notes,8)));
    R.shift(R.group(c.notes,8),12);
    assert.equal(pads[0][0][1],41);
    assert.throws(()=>R.move(c,4,6,4,false,32));
    R.move(c,4,6,6,true,32);
    R.move(c,10,12,2,false,32);
    assert.deepEqual(onsets(c.notes),[4,8,12]);
    assert.ok(S.valid(JSON.parse(JSON.stringify(d))));
    const e=run(d,t);
    e.stop();e.command({type:'strum',scene:s.id,id:t.id,notes:pads[0]});
    assert.equal(e.pending.length,2);render(e,750);assert.equal(e.sounding.length,3);
    t.riffPads=R.keyboard(t,108,'power');assert.ok(S.valid(d));
    for(const bad of [[],[[]],Array(25).fill(pads[0]),[[pads[0][0],pads[0][0]]],[[group[0]]]]){
      t.riffPads=bad;assert.equal(S.valid(d),false);
    }
    t.riffPads=pads;S.patch(t,'acid',0);assert.ok(!t.riffPads);
  }

  // Use a bass pedal as evidence when a higher, ambiguous chord in another
  // track would suggest its bottom pitch. Ignore a quiet ornamental stroke.
  {
    const {d,s,t,c}=make('bass'),g=S.add(d,'steel'),k=S.add(d,'kit');
    s.bars=4;c.length=75;
    c.notes=[0,32,64,80,128].map(x=>S.note(x,36,2));
    const chords=S.clip(s,g.id);
    chords.length=32;
    chords.notes=[S.note(0,47,1,24),...[51,58,60].map(p=>S.note(4,p,4,118))];
    S.clip(s,k.id).notes=[0,6,20,34,52].map(x=>S.note(x,36,2,110));
    const o=I.defaults(d,s,t,1);
    assert.equal(o.source,g.id);
    const v=I.compose(d,s,t,o);
    assert.deepEqual([v.root,v.from,v.to],[0,32,64]);
    assert.equal(v.part[0][1]%12,0);
    assert.ok(v.part.some(n=>n[1]%12!==0));
    for(const scope of ['bar','clip','tail']){
      const x=I.compose(d,s,t,{...o,scope});
      const outside=n=>n[0]<x.from||n[0]>=x.to;
      assert.deepEqual(x.clip.notes.filter(outside),c.notes.filter(outside));
      assert.ok(x.part.length&&S.valid(x.doc));
      if(scope==='tail')assert.deepEqual([x.from,x.to],[67,75]);
    }
    const single=I.compose(d,s,t,{...o,source:'',key:2});
    assert.equal(single.part[0][1]%12,2);
    const short=S.add(d,'acid');S.clip(s,short.id).length=1;
    assert.ok(S.valid(I.compose(d,s,short,I.defaults(d,s,short)).doc));
  }

  // Detached strikes and tied gates must take different DSP paths even
  // with nonzero groove and microtiming. A tie preserves the filter envelope.
  {
    const {d,s,t,c}=make('acid');
    d.bpm=120;d.swing=25;
    const a=[0,40,1,78,100,1,0,40],b=[2,47,1,124,100,1,-5,100];
    c.notes=[a,b];R.link(a,b,d.swing,true);
    assert.ok(R.slide(a,b,d.swing));
    const e=run(d,t);
    render(e,3000);
    const channel=e.channels.get(t.id),v=channel.mono,env=v.synth.tone.envelope;
    render(e,800);
    assert.equal(channel.mono,v);assert.equal(v.pitch,47);
    assert.ok(v.synth.tone.envelope<env&&v.synth.tone.strike>.8);
    assert.ok(v.synth.tone.current<v.synth.tone.target);
    R.link(a,b,d.swing,false);assert.ok(!R.slide(a,b,d.swing));
    const detached=run(d,t);
    render(detached,100);
    const first=detached.channels.get(t.id).mono;
    render(detached,3700);
    assert.notEqual(detached.channels.get(t.id).mono,first);
    e.stop();render(e,1000);assert.equal(channel.mono,null);
  }
  console.log('Studio riffs, context, independent variations, slice limits and 303 legato OK');
}
test().catch(e=>{console.error(e);process.exitCode=1});
