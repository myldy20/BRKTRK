// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const assert=require('node:assert/strict');
const {runInThisContext}=require('node:vm');
async function test(){
  const {studioVoices}=await import('../scripts/build-studio-voices.mjs');
  runInThisContext(studioVoices());
  for(const file of ['fx','strip','slices','model','audio','midi'])require('./studio/'+file+'.js');
  const S=Studio,B=StudioSlices,A=StudioAudio;
  const pcm=new Float32Array(48000);
  const attacks=[[0,1],[4800,.3],[8760,1],[12600,.17],[27000,.32],[44023,.8]];
  for(const [x,a] of attacks)for(let i=0;i<1700;i++)pcm[x+i]=a*Math.sin(i*.4)*Math.exp(-i/500);
  const cuts=B.detect(pcm,0,pcm.length,55);
  assert.equal(cuts.length,attacks.length+1);
  for(const [i,[x]] of attacks.entries())assert(Math.abs(cuts[i]-x)<95);
  assert(B.detect(pcm,0,pcm.length,0).length<cuts.length);
  assert.deepEqual(B.detect(new Float32Array(1024),100,940),[100,940]);
  assert.deepEqual(B.grid(180,2001,4),[180,635,1091,1546,2001]);
  assert.throws(()=>B.grid(200,201,8));
  assert.throws(()=>B.detect(pcm,20,25));
  const dense=new Float32Array(288000);
  for(let i=0;i<dense.length;i+=2320)dense[i]=1;
  assert.equal(B.detect(dense,0,dense.length,99).length,33);
  const m=B.make(cuts);
  assert.equal(B.bpm(m),120);
  assert(B.valid(m,48000));
  assert.equal(B.split(m,1),-1);
  m.pads[0].reverse=true;
  assert.equal(B.split(m,2000),1);
  assert(m.pads[1].reverse);
  B.move(m,1,-5);assert.equal(m.cuts[1],B.min);
  B.move(m,1,120000);assert.equal(m.cuts[1],m.cuts[2]-B.min);
  B.join(m,1);m.pads[0].reverse=false;
  assert(B.valid(m,pcm.length));
  const offsets=B.pattern(m);
  for(const [i,n] of offsets.entries()){
    assert.equal(n[0]*60+n[6],Math.round(m.cuts[i]/25));
    assert.equal(n[1],60+i);
  }
  const crowded=B.pattern(B.make(B.grid(0,20000,32).slice(0,32).concat(48000)));
  assert.deepEqual(crowded.map(n=>n[0]),S.range(32));
  for(let i=1;i<crowded.length;i++){
    assert(crowded[i][0]*60+crowded[i][6]>crowded[i-1][0]*60+crowded[i-1][6]);
  }
  const d=S.project(),s=d.scenes[0],t=S.add(d,'sample');
  d.bpm=120;t.fx=[];t.asset='a'+d.next++;d.assets[t.asset]={name:'test',data:S.encode(pcm)};
  B.install(s,t,m,true);
  const original=S.copy(s),b=S.addScene(d,s);
  const other=S.read(b,t.id);
  other.slices.pads[2].tune=12;
  other.notes[1][5]=3;
  const before=S.copy(other.notes);
  assert(B.reorder(other.notes,'groove',()=>.3));
  for(const [i,n] of other.notes.entries()){
    assert.deepEqual(n.slice(2),before[i].slice(2));
    if(n[0]%8===0)assert.deepEqual(n,before[i]);
  }
  B.reorder(other.notes,'rotate');
  const oldPitches=other.notes.map(n=>n[1]);
  B.reorder(other.notes,'back');assert.deepEqual(other.notes.map(n=>n[1]),oldPitches.reverse());
  assert.deepEqual(s,original);
  assert(S.valid(S.copy(d)));
  for(const invalidate of [
    (c,m)=>m.cuts[0]=-1,(c,m)=>m.cuts[1]=.1,(c,m)=>m.cuts[1]=m.cuts[0],
    (c,m)=>m.cuts[m.cuts.length-1]++,(c,m)=>m.pads.pop(),(c,m)=>m.pads[0].tune=25,
    (c,m)=>m.pads[0].level=151,(c,m)=>m.pads[1].reverse=1,(c,m)=>m.bars=9,
    (c,m)=>m.sync=1,(c,m)=>m.choke=null,c=>c.silent=1,c=>c.notes[0][1]=59,
    c=>c.notes[2][1]=120,c=>c.notes[1][0]=0,c=>c.slices=null
  ]){
    const doc=S.copy(d),c=doc.scenes[0].clips[t.id];
    invalidate(c,c.slices);assert(!S.valid(doc),invalidate.toString());
  }
  const kit=S.demo();
  kit.scenes[0].clips[kit.tracks[0].id].slices=m;assert(!S.valid(kit));
  const [duplicate]=S.duplicate(d,new Set([t.id]));
  S.read(s,duplicate).slices.pads[0].tune=1;
  assert.equal(m.pads[0].tune,0);
  assert.equal(Object.keys(d.assets).length,1);
  S.remove(d,new Set([duplicate]));
  const packed=await StudioMidi.encode(d).arrayBuffer();
  assert.equal(StudioMidi.parse(packed).lanes[0].notes[0].p,60);
  const plain=S.addScene(d);
  S.place(S.clip(plain,t.id),S.note(0,72));
  function engine(doc,sr=48000,send){
    const e=new A.Engine(sr,send);
    e.command({type:'assets',values:Object.entries(doc.assets).map(([id,a])=>[id,S.decode(a.data)])});
    e.load(structuredClone(A.prepare(doc)));
    return e;
  }
  function run(e,n){
    const l=new Float32Array(n),r=l.slice();e.process(l,r);
    for(const a of [l,r])assert(a.every(x=>isFinite(x)&&Math.abs(x)<=1));
    return l.some(x=>Math.abs(x)>1e-5);
  }
  // Exact slice boundaries, pitch and reverse, no data leaking across cuts.
  const buf=pcm.slice();buf.fill(0,0,cuts[1]);buf[cuts[1]]=1;
  const e=engine(d);
  e.samples.set(t.asset,buf);
  const channel=e.channels.get(t.id);
  const audition=p=>e.hit(channel,S.note(0,p),1500,true);
  const first=audition(60);
  assert.equal(first.inc,.5);assert.equal(first.end,cuts[1]);
  assert(!run(e,cuts[1]*2+1));
  assert(!e.sounding.length);
  const map=S.copy(m);map.pads[2]={tune:12,level:50,reverse:true};map.sync=true;
  e.command({type:'cuts',id:t.id,scene:s.id,map});
  e.tempo(180,0);
  const a=audition(62);
  assert.equal(a.cursor,cuts[3]-1);assert.equal(a.inc,-1.5);
  assert.equal(a.vel,50/127);
  assert(run(e,2000));
  e.stop();run(e,480);assert(!e.sounding.length);
  const live=engine(d);
  live.command({type:'play',id:s.id});live.command({type:'cue',id:plain.id});
  assert(run(live,96001));
  assert.equal(live.scene.id,plain.id);
  assert.equal(live.sounding.at(-1).inc,1);
  assert(!live.sounding.at(-1).slice);
  live.command({type:'cue',id:b.id});run(live,96000);
  assert.equal(live.scene.id,b.id);
  assert(live.sounding.at(-1).slice);
  // A live performance hit is audible even with an empty sequence. The
  // audio take includes the hit, but playing the pad must not add notes.
  const empty=S.copy(d),take=[];empty.scenes[0].clips[t.id].notes=[];
  const perf=engine(empty,48000,e=>{if(e.type==='pcm')take.push(new Int16Array(e.bytes))});
  perf.command({type:'play',id:s.id,record:true});
  assert(!run(perf,1024));
  perf.command({type:'perform',scene:s.id,id:t.id,note:S.note(0,61,4,100)});
  assert(run(perf,2048));perf.stop();
  assert(take[0].subarray(0,2048).every(x=>!x)&&take[0].subarray(2048).some(x=>x));
  assert.equal(perf.scene.clips.length,0);
  const real=engine(d,44100);
  real.command({type:'play',id:s.id});
  run(real,512);
  const press=id=>real.command({type:'perform',id:t.id,scene:id,note:S.note(0,62)});
  press(b.id);assert.equal(real.sounding.length,1);
  press(s.id);assert.equal(real.sounding.length,2);
  run(real,500);assert.equal(real.sounding.length,1);
  real.scene.slices[t.id].choke=false;
  press(s.id);run(real,500);assert.equal(real.sounding.length,2);
  real.stop();run(real,512);assert.equal(real.sounding.length,0);

  // Resample the actual renderer. Source stays intact; only its copy is
  // silenced. Ghost kick triggers still drive the original bass sidechain.
  const demo=S.demo(),base=demo.scenes[0],drums=demo.tracks[0];
  const initial=S.copy(base);
  assert.throws(()=>B.capture(demo,base,demo.tracks[2],0),/тишина/);
  const capture=B.capture(demo,base,drums,0);
  assert.equal(capture.pcm.length,Math.round(24000*240/136));
  const variation=B.variation(demo,base,drums,0,capture,B.make(B.detect(capture.pcm,0,capture.pcm.length)));
  const vs=variation.scene,vt=variation.track;
  assert.deepEqual(base,initial);assert(S.valid(S.copy(demo)));
  assert(vs.clips[drums.id].silent&&!base.clips[drums.id].silent);
  assert(vs.clips[vt.id].notes.length>1);
  const chunks=[];
  const bounce=engine(demo,48000,e=>{if(e.type==='pcm')chunks.push(e.bytes)});
  bounce.command({type:'play',id:vs.id,record:true});
  assert(run(bounce,1000));assert(!bounce.sounding.some(x=>x.c.t.id===drums.id));
  assert(bounce.sounding.some(x=>x.c.t.id===vt.id));
  assert(bounce.channels.get(demo.tracks[1].id).reduction<1);
  bounce.command({type:'cue',id:base.id});
  assert(run(bounce,84000));assert.equal(bounce.scene.id,base.id);
  assert(bounce.sounding.some(x=>x.c.t.id===drums.id));
  bounce.stop();assert.equal(A.wav(chunks,48000).size,44+85000*4);
  run(bounce,480);assert(!bounce.sounding.length);
  StudioFX.removeSoundLanes(demo,vt);S.patch(vt,'fm');S.prune(demo);
  assert(!vs.clips[vt.id].slices);assert(S.valid(demo));
  console.log('Studio sampler OK: detection, boundaries, pads, scene maps, bounce, launch, recording');
}
test().catch(error=>{console.error(error);process.exitCode=1});
